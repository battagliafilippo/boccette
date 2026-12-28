(function (global) {
  "use strict";

  var frameInterval = 0.008;
  var requestCounter = 0;

  function makeEngine() {
    var balls = [];
    var pins = [];
    var result = null;
    var elapsed = 0;
    var events = { collisions: [], pockets: [], outOfField: [], tableContacts: [] };
    var shotId = null;
    var shotHistory = [];
    var emittedPockets = new Set();
    var activeContacts = new Set();
    var disabled = new Set();

    function entities() {
      return balls.map(function (ball) {
        return { spec: ball, kind: "ball", radius: ball.r };
      }).concat(pins.map(function (pin) {
        return { spec: pin, kind: "pin", radius: pin.standing === false && Number.isFinite(pin.fallenRadius) ? pin.fallenRadius : pin.r };
      }));
    }

    function frameAt(index, id) {
      if (!result || !result.frames.length) return null;
      var safeIndex = Math.max(0, Math.min(index, result.frames.length - 1));
      var frame = result.frames[safeIndex];
      var point = frame[id];
      if (!point) return null;
      var heights = result.frameHeights && result.frameHeights[safeIndex];
      var height = heights && Number.isFinite(heights[id]) ? heights[id] : null;
      if (height === null) {
        var entity = entityForId(id);
        height = entity && Number.isFinite(entity.spec.r) ? entity.spec.r : 0;
      }
      return { x: point.x, y: point.y, z: height };
    }

    function lastPositionAt(index, id) {
      for (var i = Math.min(index, result.frames.length - 1); i >= 0; i--) {
        var point = frameAt(i, id);
        if (point) return point;
      }
      return null;
    }

    function pointAt(time, id) {
      if (!result || !result.frames.length) return null;
      var raw = Math.max(0, time / frameInterval);
      var index = Math.min(Math.floor(raw), result.frames.length - 1);
      var nextIndex = Math.min(index + 1, result.frames.length - 1);
      var a = frameAt(index, id) || lastPositionAt(index, id);
      var b = frameAt(nextIndex, id) || a;
      if (!a || !b) return a || b;
      var t = index === nextIndex ? 0 : raw - index;
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        z: a.z + (b.z - a.z) * t
      };
    }

    function sweptContact(a0, a1, b0, b1, radius) {
      if (!a0 || !a1 || !b0 || !b1) return null;
      var sx = a0.x - b0.x;
      var sy = a0.y - b0.y;
      var sz = a0.z - b0.z;
      var dx = (a1.x - a0.x) - (b1.x - b0.x);
      var dy = (a1.y - a0.y) - (b1.y - b0.y);
      var dz = (a1.z - a0.z) - (b1.z - b0.z);
      var lengthSq = dx * dx + dy * dy + dz * dz;
      // Swept segments already prevent tunneling; do not inflate the physical
      // radius, or near misses become false collision events.
      var contactRadius = radius;
      var c = sx * sx + sy * sy + sz * sz - contactRadius * contactRadius;
      var t = 0;
      if (c > 0) {
        if (lengthSq <= 1e-14) return null;
        var b = 2 * (sx * dx + sy * dy + sz * dz);
        var discriminant = b * b - 4 * lengthSq * c;
        if (discriminant < 0) return null;
        t = (-b - Math.sqrt(discriminant)) / (2 * lengthSq);
        if (t < -1e-9 || t > 1 + 1e-9) return null;
        t = Math.max(0, Math.min(1, t));
      }
      var ax = a0.x + (a1.x - a0.x) * t;
      var ay = a0.y + (a1.y - a0.y) * t;
      var az = a0.z + (a1.z - a0.z) * t;
      var bx = b0.x + (b1.x - b0.x) * t;
      var by = b0.y + (b1.y - b0.y) * t;
      var bz = b0.z + (b1.z - b0.z) * t;
      var nx = ax - bx;
      var ny = ay - by;
      var nz = az - bz;
      var nearest = Math.hypot(nx, ny, nz);
      var length = nearest || 1;
      var normalX3 = nx / length;
      var normalY3 = ny / length;
      var normalZ3 = nz / length;
      var relativeNormalDisplacement = dx * normalX3 + dy * normalY3 + dz * normalZ3;
      // Ignore round-off at a grazing tangent; it has no meaningful normal impulse.
      if (relativeNormalDisplacement >= -1e-8) return null;
      var horizontalNormalLength = Math.hypot(normalX3, normalY3) || 1;
      return {
        timeFraction: t,
        pointM: { x: (ax + bx) / 2, y: (ay + by) / 2 },
        normal: { x: normalX3 / horizontalNormalLength, y: normalY3 / horizontalNormalLength }
      };
    }

    function sweptBallPinContact(ball0, ball1, pin0, pin1, ballRadius, pinRadius, pinHeight) {
      if (!ball0 || !ball1 || !pin0 || !pin1) return null;
      var pinBaseZ = pin0.z - (pin0.pinBaseOffset || 0);
      function stateAt(t) {
        var bx = ball0.x + (ball1.x - ball0.x) * t;
        var by = ball0.y + (ball1.y - ball0.y) * t;
        var bz = ball0.z + (ball1.z - ball0.z) * t;
        var px = pin0.x + (pin1.x - pin0.x) * t;
        var py = pin0.y + (pin1.y - pin0.y) * t;
        var pz = pinBaseZ + (pin1.z - (pin1.pinBaseOffset || 0) - pinBaseZ) * t;
        var dx = bx - px, dy = by - py;
        var horizontal = Math.hypot(dx, dy);
        var radialGap = Math.max(0, horizontal - pinRadius);
        var verticalGap = bz < pz ? pz - bz : bz > pz + pinHeight ? bz - (pz + pinHeight) : 0;
        return { bx: bx, by: by, bz: bz, px: px, py: py, pz: pz,
          dx: dx, dy: dy, horizontal: horizontal,
          separation: Math.hypot(radialGap, verticalGap) - ballRadius };
      }
      var start = stateAt(0);
      var hitT = start.separation <= 0 ? 0 : null;
      var previousT = 0;
      // Frames are 8 ms apart. Subdivision keeps the swept cylinder check
      // reliable while the ball rises or falls through the pin's height.
      for (var sample = 1; hitT === null && sample <= 32; sample++) {
        var t = sample / 32;
        var candidate = stateAt(t);
        if (candidate.separation <= 0) {
          var low = previousT, high = t;
          for (var iteration = 0; iteration < 24; iteration++) {
            var middle = (low + high) / 2;
            if (stateAt(middle).separation <= 0) high = middle;
            else low = middle;
          }
          hitT = high;
        } else {
          previousT = t;
        }
      }
      if (hitT === null) return null;
      var at = stateAt(hitT);
      var next = stateAt(Math.min(1, hitT + 1e-4));
      if (next.separation >= at.separation - 1e-10 && hitT < 1) return null;
      var horizontal = at.horizontal;
      var surfaceX = at.px, surfaceY = at.py;
      if (horizontal > pinRadius && horizontal > 1e-12) {
        surfaceX += at.dx / horizontal * pinRadius;
        surfaceY += at.dy / horizontal * pinRadius;
      } else {
        surfaceX = at.bx;
        surfaceY = at.by;
      }
      var closestZ = Math.max(at.pz, Math.min(at.bz, at.pz + pinHeight));
      var normalX = at.bx - surfaceX, normalY = at.by - surfaceY, normalZ = at.bz - closestZ;
      var normalLength = Math.hypot(normalX, normalY, normalZ) || 1;
      normalX /= normalLength; normalY /= normalLength; normalZ /= normalLength;
      var horizontalLength = Math.hypot(normalX, normalY);
      var normal = horizontalLength > 1e-12
        ? { x: normalX / horizontalLength, y: normalY / horizontalLength }
        : { x: 1, y: 0 };
      var cueContactX = at.bx - ballRadius * normalX;
      var cueContactY = at.by - ballRadius * normalY;
      return { timeFraction: hitT,
        pointM: { x: (cueContactX + surfaceX) / 2, y: (cueContactY + surfaceY) / 2 },
        normal3d: { x: normalX, y: normalY, z: normalZ },
        normal: normal };
    }

    function canonicalKind(entity) {
      if (entity.kind === "pin") return "birillo";
      return entity.spec.kind === "pallino" || entity.spec.key === "blue" ? "pallino" : "boccia";
    }

    function entityForId(id) {
      return entities().find(function (entity) { return entity.spec.id === id; }) || null;
    }

    function recordShotEvent(type, details, timeSeconds) {
      if (!shotId) return;
      shotHistory.push(Object.assign({ type: type, timeSeconds: Number.isFinite(timeSeconds) ? timeSeconds : elapsed }, details || {}));
    }

    function pairKey(a, b) {
      return a.spec.id < b.spec.id
        ? a.spec.id + "\u0000" + b.spec.id
        : b.spec.id + "\u0000" + a.spec.id;
    }

    function detectCollisions(frameIndex) {
      var currentContacts = new Set();
      var bodies = entities();
      for (var i = 0; i < bodies.length; i++) {
        for (var j = i + 1; j < bodies.length; j++) {
          var a = bodies[i];
          var b = bodies[j];
          if (disabled.has(a.spec.id) || disabled.has(b.spec.id)) continue;
          // Pin-to-pin contacts are resolved by the boccette swept pin solver.
          if (a.kind === "pin" && b.kind === "pin") continue;
          var a0 = frameAt(frameIndex - 1, a.spec.id) || lastPositionAt(frameIndex - 1, a.spec.id);
          var a1 = frameAt(frameIndex, a.spec.id) || a0;
          var b0 = frameAt(frameIndex - 1, b.spec.id) || lastPositionAt(frameIndex - 1, b.spec.id);
          var b1 = frameAt(frameIndex, b.spec.id) || b0;
          var contact;
          if (a.kind === "pin") {
            contact = sweptBallPinContact(b0, b1,
              Object.assign({}, a0, { pinBaseOffset: a.spec.r }),
              Object.assign({}, a1, { pinBaseOffset: a.spec.r }), b.radius, a.radius,
              a.spec.standing === false ? 0.010 : 0.020);
          } else if (b.kind === "pin") {
            contact = sweptBallPinContact(a0, a1,
              Object.assign({}, b0, { pinBaseOffset: b.spec.r }),
              Object.assign({}, b1, { pinBaseOffset: b.spec.r }), a.radius, b.radius,
              b.spec.standing === false ? 0.010 : 0.020);
          } else {
            contact = sweptContact(a0, a1, b0, b1, a.radius + b.radius);
          }
          if (!contact) continue;
          var candidateTime = (frameIndex - 1 + contact.timeFraction) * frameInterval;
          var hasExactShotContact = a.kind !== "pin" && b.kind !== "pin" && (result.ballBallContacts || []).some(function (exact) {
            var samePair = (exact.cueBallId === a.spec.id && exact.objectBallId === b.spec.id) ||
              (exact.cueBallId === b.spec.id && exact.objectBallId === a.spec.id);
            return samePair && Math.abs(exact.timeSeconds - candidateTime) <= frameInterval;
          });
          if (hasExactShotContact) continue;
          var velocityA = { x: (a1.x - a0.x) / frameInterval, y: (a1.y - a0.y) / frameInterval };
          var velocityB = { x: (b1.x - b0.x) / frameInterval, y: (b1.y - b0.y) / frameInterval };
          var velocityAZ = (a1.z - a0.z) / frameInterval;
          var velocityBZ = (b1.z - b0.z) / frameInterval;
          var previousA = frameAt(frameIndex - 2, a.spec.id) || lastPositionAt(frameIndex - 2, a.spec.id);
          var previousB = frameAt(frameIndex - 2, b.spec.id) || lastPositionAt(frameIndex - 2, b.spec.id);
          var incomingVelocityA = previousA
            ? { x: (a0.x - previousA.x) / frameInterval, y: (a0.y - previousA.y) / frameInterval }
            : velocityA;
          var incomingVelocityB = previousB
            ? { x: (b0.x - previousB.x) / frameInterval, y: (b0.y - previousB.y) / frameInterval }
            : velocityB;
          var incomingVelocityAZ = previousA ? (a0.z - previousA.z) / frameInterval : (a1.z - a0.z) / frameInterval;
          var incomingVelocityBZ = previousB ? (b0.z - previousB.z) / frameInterval : (b1.z - b0.z) / frameInterval;
          var eventNormal3d = contact.normal3d || null;
          var ballCenterHeightM = a.kind === "pin"
            ? b0.z + (b1.z - b0.z) * contact.timeFraction
            : b.kind === "pin" ? a0.z + (a1.z - a0.z) * contact.timeFraction : null;
          var ballCenterPositionM = a.kind === "pin"
            ? { x: b0.x + (b1.x - b0.x) * contact.timeFraction, y: b0.y + (b1.y - b0.y) * contact.timeFraction }
            : b.kind === "pin" ? { x: a0.x + (a1.x - a0.x) * contact.timeFraction, y: a0.y + (a1.y - a0.y) * contact.timeFraction } : null;
          if (eventNormal3d && a.kind === "pin") {
            eventNormal3d = { x: -eventNormal3d.x, y: -eventNormal3d.y, z: -eventNormal3d.z };
          }
          var incomingNormalSpeedMs = null;
          if (eventNormal3d && (a.kind === "pin" || b.kind === "pin")) {
            var ballIsA = a.kind !== "pin";
            var relativeX = ballIsA ? incomingVelocityA.x - incomingVelocityB.x : incomingVelocityB.x - incomingVelocityA.x;
            var relativeY = ballIsA ? incomingVelocityA.y - incomingVelocityB.y : incomingVelocityB.y - incomingVelocityA.y;
            var relativeZ = ballIsA ? incomingVelocityAZ - incomingVelocityBZ : incomingVelocityBZ - incomingVelocityAZ;
            var relativeAlongNormal = relativeX * eventNormal3d.x + relativeY * eventNormal3d.y + relativeZ * eventNormal3d.z;
            incomingNormalSpeedMs = ballIsA ? -relativeAlongNormal : relativeAlongNormal;
          }
          var key = pairKey(a, b);
          currentContacts.add(key);
          if (!activeContacts.has(key)) {
            var collision = {
              a: { kind: a.kind, id: a.spec.id },
              b: { kind: b.kind, id: b.spec.id },
              type: "collision",
            timeSeconds: (frameIndex - 1 + contact.timeFraction) * frameInterval,
              aId: a.spec.id,
              bId: b.spec.id,
              aKind: canonicalKind(a),
              bKind: canonicalKind(b),
              velocityA: velocityA,
              velocityB: velocityB,
              incomingVelocityA: incomingVelocityA,
              incomingVelocityB: incomingVelocityB,
              incomingVelocityAZ: incomingVelocityAZ,
              incomingVelocityBZ: incomingVelocityBZ,
              velocityAZ: velocityAZ,
              velocityBZ: velocityBZ,
              incomingNormalSpeedMs: incomingNormalSpeedMs,
              ballCenterHeightM: ballCenterHeightM,
              ballCenterPositionM: ballCenterPositionM,
              contactPointM: contact.pointM,
              normal: contact.normal,
              normal3d: eventNormal3d
            };
            events.collisions.push(collision);
            recordShotEvent("collision", {
              aId: collision.aId,
              bId: collision.bId,
              aKind: collision.aKind,
              bKind: collision.bKind,
              velocityA: collision.velocityA,
              velocityB: collision.velocityB,
              incomingVelocityA: collision.incomingVelocityA,
              incomingVelocityB: collision.incomingVelocityB,
              incomingVelocityAZ: collision.incomingVelocityAZ,
              incomingVelocityBZ: collision.incomingVelocityBZ,
              velocityAZ: collision.velocityAZ,
              velocityBZ: collision.velocityBZ,
              incomingNormalSpeedMs: collision.incomingNormalSpeedMs,
              ballCenterHeightM: collision.ballCenterHeightM,
              ballCenterPositionM: collision.ballCenterPositionM,
              contactPointM: collision.contactPointM,
              normal: collision.normal,
              normal3d: collision.normal3d
            }, collision.timeSeconds);
          }
        }
      }
      activeContacts = currentContacts;
    }

    function detectPockets(frameIndex) {
      if (!result) return;
      var previous = result.frames[Math.max(0, frameIndex - 1)] || {};
      var current = result.frames[Math.min(frameIndex, result.frames.length - 1)] || {};
      var holes = [
        { id: "high-left", category: "high", name: "alta sinistra", x: 0, y: 2.54 },
        { id: "high-right", category: "high", name: "alta destra", x: 1.27, y: 2.54 },
        { id: "low-left", category: "low", name: "bassa sinistra", x: 0, y: 0 },
        { id: "low-right", category: "low", name: "bassa destra", x: 1.27, y: 0 },
        { id: "side-left", category: "central", name: "centrale sinistra", x: 0, y: 1.27 },
        { id: "side-right", category: "central", name: "centrale destra", x: 1.27, y: 1.27 }
      ];
      (result.pocketed || []).forEach(function (id) {
        if (disabled.has(id) || emittedPockets.has(id) || current[id]) return;
        var enginePoint = result.pocketPositions && result.pocketPositions[id];
        var matched = enginePoint ? holes.reduce(function (best, hole) {
          var d = Math.hypot(enginePoint.x - hole.x, enginePoint.y - hole.y);
          return !best || d < best.distance ? { id: hole.id, category: hole.category, name: hole.name, distance: d, positionM: { x: hole.x, y: hole.y } } : best;
        }, null) : null;
        var exactMatch = matched && matched.distance <= 0.01 ? matched : null;
        var point = enginePoint || previous[id] || null;
        var nearest = exactMatch;
        var detection = "engine_capture_position";
        if (!nearest && previous[id]) {
          point = previous[id];
          nearest = holes.reduce(function (best, hole) {
            var d = Math.hypot(point.x - hole.x, point.y - hole.y);
            return !best || d < best.distance ? { id: hole.id, category: hole.category, name: hole.name, distance: d, positionM: { x: hole.x, y: hole.y } } : best;
          }, null);
          detection = enginePoint ? "nearest_pre_capture_sample_engine_center_unmatched" : "nearest_pre_capture_sample";
        }
        emittedPockets.add(id);
        events.pockets.push({ id: id, hole: nearest ? nearest.name : "non determinata", holeId: nearest ? nearest.id : null });
        recordShotEvent("pocketed", {
          objectId: id,
          holeId: nearest ? nearest.id : null,
          holeCategory: nearest ? nearest.category : null,
          capturePointM: point ? { x: point.x, y: point.y } : null,
          holePositionM: nearest ? nearest.positionM : null,
          holeDetection: detection,
          holeDetectionDistanceM: exactMatch ? exactMatch.distance : null
        }, frameIndex * frameInterval);
      });

    }

    function reset(ballSpecs, pinSpecs) {
      balls = ballSpecs;
      pins = pinSpecs;
      result = null;
      elapsed = 0;
      events = { collisions: [], pockets: [], outOfField: [], tableContacts: [] };
      shotId = null;
      shotHistory = [];
      emittedPockets = new Set();
      activeContacts = new Set();
      disabled = new Set();
    }

    function launch(id, vx, vy, sideSpin, rollFactor, launchElevationDeg) {
      var shooter = balls.find(function (ball) { return ball.id === id; });
      if (!shooter) return false;
      var horizontalSpeed = Math.hypot(vx, vy);
      if (horizontalSpeed <= 0) return false;
      var elevation = Math.max(0, Math.min(45, launchElevationDeg || 0));
      var speed = horizontalSpeed / Math.cos(elevation * Math.PI / 180);

      var response = null;
      var requestId = "shot-" + (++requestCounter);
      shotId = requestId;
      shotHistory = [];
      function receive(event) {
        var payload;
        try { payload = JSON.parse(event.detail); } catch (_) { return; }
        if (payload.requestId === requestId) response = payload;
      }
      global.addEventListener("boccette-pool-response", receive);
      global.dispatchEvent(new CustomEvent("boccette-pool-request", {
        detail: JSON.stringify({
          type: "simulate",
          requestId: requestId,
          shotBallId: id,
          speedMs: speed,
          launchElevationDeg: elevation,
          aimX: vx / horizontalSpeed,
          aimY: vy / horizontalSpeed,
          shotBallRadiusM: shooter.r,
          sideSpin: sideSpin || 0,
          rollSpinFactor: Number.isFinite(rollFactor) ? rollFactor : 1,
          balls: balls.filter(function (ball) { return ball.inPlay && !ball.burned; }).map(function (ball) {
            return {
              id: ball.id, x: ball.x, y: ball.y,
              kind: ball.key === "blue" ? "pallino" : "boccia",
              pocketed: !ball.inPlay
            };
          }).concat(pins.filter(function (pin) { return !pin.offTable; }).map(function (pin) {
            return { id: pin.id, x: pin.x, y: pin.y, kind: "pin", pocketed: false };
          }))
        })
      }));
      global.removeEventListener("boccette-pool-response", receive);
      if (!response || response.type !== "result") {
        shotId = null;
        shotHistory = [];
        return false;
      }

      result = response;
      frameInterval = response.frameIntervalSeconds || 0.008;
      elapsed = 0;
      events = { collisions: [], pockets: [], outOfField: [], tableContacts: [] };
      emittedPockets = new Set();
      activeContacts = new Set();
      disabled = new Set();
      return true;
    }

    function step(dt) {
      if (!result || !result.frames.length) return;
      var oldIndex = Math.floor(elapsed / frameInterval);
      var oldElapsed = elapsed;
      var duration = Math.max(0, (result.frames.length - 1) * frameInterval);
      elapsed = Math.min(duration, elapsed + dt);
      var newIndex = Math.floor(elapsed / frameInterval);
      for (var index = oldIndex + 1; index <= newIndex; index++) {
        detectCollisions(index);
        detectPockets(index);
      }
      (result.ballBallContacts || []).forEach(function (contact) {
        if (contact.timeSeconds <= oldElapsed || contact.timeSeconds > elapsed) return;
        if (disabled.has(contact.cueBallId) || disabled.has(contact.objectBallId)) return;
        var cueEntity = entityForId(contact.cueBallId);
        var objectEntity = entityForId(contact.objectBallId);
        // Pins are cylinders/discs in the game model, not spheres. Their
        // contacts are emitted by the height-aware swept pin geometry above.
        if ((cueEntity && cueEntity.kind === "pin") || (objectEntity && objectEntity.kind === "pin")) return;
        var cuePoint = pointAt(contact.timeSeconds, contact.cueBallId);
        var objectPoint = pointAt(contact.timeSeconds, contact.objectBallId);
        var exactEvent = {
          a: { kind: cueEntity ? cueEntity.kind : "ball", id: contact.cueBallId },
          b: { kind: objectEntity ? objectEntity.kind : "ball", id: contact.objectBallId },
          type: "collision",
          timeSeconds: contact.timeSeconds,
          aId: contact.cueBallId,
          bId: contact.objectBallId,
          aKind: cueEntity ? canonicalKind(cueEntity) : "boccia",
          bKind: objectEntity ? canonicalKind(objectEntity) : "boccia",
          normal: contact.normal,
          contactPointM: cuePoint && objectPoint
            ? { x: (cuePoint.x + objectPoint.x) / 2, y: (cuePoint.y + objectPoint.y) / 2 }
            : null,
          incomingNormalSpeedMs: contact.incomingNormalSpeedMs,
          exactEngineContact: true
        };
        events.collisions.push(exactEvent);
        recordShotEvent("collision", exactEvent, contact.timeSeconds);
      });
      (result.outOfField || []).forEach(function (contact) {
        if (contact.timeSeconds <= oldElapsed || contact.timeSeconds > elapsed || disabled.has(contact.ballId)) return;
        var event = {
          objectId: contact.ballId,
          exitEdge: contact.exitEdge,
          positionM: contact.positionM,
          lastPositionM: contact.positionM,
          heightM: contact.heightM
        };
        events.outOfField.push(event);
        disabled.add(contact.ballId);
        recordShotEvent("out_of_field", event, contact.timeSeconds);
      });
      (result.tableContacts || []).forEach(function (contact) {
        if (contact.timeSeconds <= oldElapsed || contact.timeSeconds > elapsed) return;
        if (disabled.has(contact.ballId)) return;
        var event = {
          objectId: contact.ballId,
          positionM: contact.positionM,
          heightM: contact.heightM
        };
        events.tableContacts.push(event);
        recordShotEvent("table_contact", event, contact.timeSeconds);
      });
      (result.rails || []).forEach(function (rail) {
        if (!disabled.has(rail.ballId) && rail.timeSeconds > elapsed - dt && rail.timeSeconds <= elapsed) {
          var railEvent = {
            a: { kind: "ball", id: rail.ballId },
            b: { kind: "rail", id: rail.rail },
            type: "rail_contact",
            objectId: rail.ballId,
            railId: rail.rail
          };
          events.collisions.push(railEvent);
          var position = pointAt(rail.timeSeconds, rail.ballId);
          var railSpec = balls.find(function (ball) { return ball.id === rail.ballId; });
          recordShotEvent("rail_contact", {
            objectId: rail.ballId,
            objectKind: railSpec && (railSpec.key === "blue" || railSpec.kind === "pallino") ? "pallino" : "boccia",
            railId: rail.rail,
            positionM: position ? { x: position.x, y: position.y } : null
          }, rail.timeSeconds);
        }
      });
    }

    function sync(ballSpecs, pinSpecs) {
      if (!result || !result.frames.length) return;
      var duration = Math.max(0, (result.frames.length - 1) * frameInterval);
      var index = Math.min(Math.floor(elapsed / frameInterval), result.frames.length - 1);
      var nextIndex = Math.min(index + 1, result.frames.length - 1);
      var fraction = index === nextIndex ? 0 : (elapsed / frameInterval) - index;
      function update(spec) {
        if (disabled.has(spec.id)) return;
        var current = frameAt(index, spec.id) || lastPositionAt(index, spec.id);
        var next = frameAt(nextIndex, spec.id) || current;
        if (!current || !next) return;
        spec.x = current.x + (next.x - current.x) * fraction;
        spec.y = current.y + (next.y - current.y) * fraction;
        spec.z = current.z + (next.z - current.z) * fraction;
        if (elapsed < duration && nextIndex !== index) {
          spec.vx = (next.x - current.x) / frameInterval;
          spec.vy = (next.y - current.y) / frameInterval;
          spec.vz = (next.z - current.z) / frameInterval;
        } else {
          spec.vx = 0;
          spec.vy = 0;
          spec.vz = 0;
        }
        if(!Number.isFinite(spec.vz))spec.vz=0;
        if (spec.key === "blue") spec.omega = 0;
      }
      ballSpecs.forEach(update);
      pinSpecs.forEach(update);
    }

    function drainEvents() {
      var drained = events;
      events = { collisions: [], pockets: [], outOfField: [], tableContacts: [] };
      return drained;
    }

    function getShotEvents() {
      return shotHistory.map(function (event, index) {
        return Object.assign({}, event, {
          eventId: shotId + "-event-" + (index + 1),
          shotId: shotId,
          sequence: index + 1
        });
      }).sort(function (a, b) {
        return a.timeSeconds - b.timeSeconds || a.sequence - b.sequence;
      }).map(function (event, index) {
        event.sequence = index + 1;
        event.eventId = shotId + "-event-" + (index + 1);
        return event;
      });
    }

    function getClosestApproach(idA, idB) {
      if (!result || !Array.isArray(result.frames)) return null;
      var closest = null;
      result.frames.forEach(function (frame, frameIndex) {
        var a = frame[idA], b = frame[idB];
        if (!a || !b) return;
        var dx=a.x-b.x,dy=a.y-b.y,distance=Math.hypot(dx,dy);
        var pointA = frameAt(frameIndex, idA), pointB = frameAt(frameIndex, idB);
        var distance3d = pointA && pointB ? Math.hypot(dx, dy, pointA.z - pointB.z) : distance;
        if(!closest||distance<closest.distance)closest={distance:distance,distance3d:distance3d,dx:dx,dy:dy,frameIndex:frameIndex};
      });
      return closest;
    }

    function getShotReport(finalObjects, pointAwards, foul) {
      if (!shotId) return null;
      var shotEvents = getShotEvents();
      // Gli eventi dei sottopassi dinamici possono cadere dopo l’ultimo frame pool.
      var duration = shotEvents.reduce(function (latest, event) {
        return Math.max(latest, event.timeSeconds);
      }, Math.max(0, elapsed));
      shotEvents.push({
        eventId: shotId + "-event-" + (shotEvents.length + 1),
        shotId: shotId,
        sequence: shotEvents.length + 1,
        timeSeconds: duration,
        type: "shot_settled",
        simulationDurationSeconds: duration,
        objects: finalObjects
      });
      return {
        shotId: shotId,
        events: shotEvents,
        finalObjects: finalObjects,
        pointAwards: pointAwards || [],
        foul: foul || null
      };
    }

    return {
      reset: reset,
      launch: launch,
      step: step,
      sync: sync,
      drainEvents: drainEvents,
      recordEvent: recordShotEvent,
      getShotId: function () { return shotId; },
      getCurrentTime: function () { return elapsed; },
      getShotEvents: getShotEvents,
      getClosestApproach: getClosestApproach,
      getExactContacts: function () {
        return result && Array.isArray(result.ballBallContacts) ? result.ballBallContacts.slice() : [];
      },
      getShotReport: getShotReport,
      isSettled: function () {
        return !result || elapsed >= Math.max(0, (result.frames.length - 1) * frameInterval);
      },
      disableBall: function (id) { disabled.add(id); }
    };
  }

  global.BoccettePoolModule = { makeEngine: makeEngine };
})(window);
