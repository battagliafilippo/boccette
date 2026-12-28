(function (root, factory) {
  "use strict";
  var api = factory();
  root.BoccetteRulesModule = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var POCKET_VALUE = 2;
  var PENALTY_ORDER_HIGH_TO_LOW = ["high", "center-high", "center-low", "low"];
  var PENALTY_ORDER_LOW_TO_HIGH = ["low", "center-low", "center-high", "high"];

  function resolution(context, status, reason) {
    return {
      shotId: context && context.shotId || null,
      status: status,
      reason: reason || null,
      scoreDeltas: [],
      objectActions: [],
      turn: { nextPlayerId: null, reason: "undetermined" },
      handState: "in_progress",
      measurementOrigin: null,
      pendingDecision: null,
      notes: []
    };
  }
  function resolveEarlyStop(context,actorPlayerId,moving){
    if(!context||!context.shotId||!context.shotBallId||!moving||
      ![context.shooterPlayerId,context.opponentPlayerId].includes(actorPlayerId)||
      !context.shooterPlayerId||!context.opponentPlayerId||context.shooterPlayerId===context.opponentPlayerId)
      return resolution(context,"invalid_input","arresto_anticipato_non_valido");
    var beneficiary=actorPlayerId===context.shooterPlayerId?context.opponentPlayerId:context.shooterPlayerId;
    var out=resolution(context,"applied","articolo_4_arresto_anticipato");
    out.scoreDeltas=[{playerId:beneficiary,points:12,reason:"arresto_anticipato"}];
    out.objectActions=[{type:"annul_shot_ball",objectId:context.shotBallId}];
    return out;
  }
  function resolveStationaryDisplacement(state,actorPlayerId){
    if(!state||state.phase!=="ordinary_play"||state.moving||
      !Array.isArray(state.playerIds)||state.playerIds.length!==2||
      !state.playerIds.includes(actorPlayerId)||!state.remainingByPlayer||!state.lastThrownByPlayer)
      return {status:"invalid_input"};
    var remaining=state.remainingByPlayer[actorPlayerId];
    if(!Number.isInteger(remaining)||remaining<0||remaining>4)return {status:"invalid_input"};
    var last=state.lastThrownByPlayer[actorPlayerId];
    if(!remaining&&!last)return {status:"invalid_input"};
    return {status:"applied",reason:"articolo_4_q",actorPlayerId:actorPlayerId,
      action:remaining?"annul_unplayed":"remove_last_played",objectId:remaining?null:last,
      remainingAfter:remaining?remaining-1:0};
  }

  function resolveArticle8(event) {
    if (!event || !["disturbance","wrong_color","obstruction","previous_hand","smoking"].includes(event.type))
      return { status: "invalid_input" };
    if (event.type === "disturbance") {
      if (event.stage !== "before_next_shot" || typeof event.refereeRepeat !== "boolean") return { status: "invalid_input" };
      return { status: "applied", action: event.refereeRepeat ? "repeat_last_shot" : "keep_result" };
    }
    if (event.type === "wrong_color") {
      if (!event.ballId || !event.expectedPlayerId || !event.actualPlayerId || event.expectedPlayerId === event.actualPlayerId)
        return { status: "invalid_input" };
      return { status: "applied", action: event.measurementPending ? "measure_before_replacement" : "replace_at_rest",
        ballId: event.ballId, expectedPlayerId: event.expectedPlayerId, validShot: true };
    }
    if (event.type === "obstruction") {
      if (typeof event.refereeSuspend !== "boolean") return { status: "invalid_input" };
      return { status: "applied", action: event.refereeSuspend ? "suspend" : "continue" };
    }
    return { status: "applied", action: event.type === "previous_hand" ? "keep_closed_hand" : "venue_rule" };
  }

  function resolveArticle9(state, event) {
    if (!state || !Array.isArray(state.members) || state.members.length !== 2 ||
        new Set(state.members).size !== 2 || !state.members.every(function(id){return typeof id==="string"&&id;}) || !event)
      return { status: "invalid_input" };
    var counts=Object.assign({},state.counts);
    if (!state.members.every(function(id){return Number.isInteger(counts[id])&&counts[id]>=0;})) return {status:"invalid_input"};
    if (event.type==="select") {
      if (!state.members.includes(event.playerId)) return {status:"invalid_player"};
      if (state.openingValid && event.phase==="initial_bocciata" && event.playerId!==state.acchitoPlayerId)
        return {status:"invalid_player",reason:"same_player_required"};
      if (counts[event.playerId]>=2 && !event.allowIrregular) return {status:"quota_exhausted"};
      return {status:"applied",playerId:event.playerId,irregular:counts[event.playerId]>=2};
    }
    if (event.type==="played") {
      if (!state.members.includes(event.playerId) || !event.ballId) return {status:"invalid_input"};
      counts[event.playerId]++;
      return {status:"applied",state:Object.assign({},state,{counts, last:{playerId:event.playerId,ballId:event.ballId},openingValid:state.openingValid})};
    }
    if (event.type==="report_excess") {
      if (!state.last || counts[state.last.playerId]<=2) return {status:"no_excess"};
      if (!event.beforeNextShot) return {status:"too_late"};
      counts[state.last.playerId]--;
      return {status:"applied",action:"cancel_last_ball",ballId:state.last.ballId,state:Object.assign({},state,{counts,last:null})};
    }
    return {status:"invalid_input"};
  }

  // Art. 10.A si applica nelle manifestazioni con arbitro ufficiale.
  function resolveArticle10(state, event) {
    if (!state || !Array.isArray(state.playerIds) || !state.playerIds.length ||
        new Set(state.playerIds).size !== state.playerIds.length ||
        !state.playerIds.every(function(id){return typeof id==="string"&&id;}) || !event)
      return {status:"invalid_input"};
    var warnings=Object.assign({},state.warnings);
    if (!state.playerIds.every(function(id){return Number.isInteger(warnings[id])&&warnings[id]>=0;}))
      return {status:"invalid_input"};
    if (event.type==="delay") {
      if (!state.playerIds.includes(event.playerId) || typeof event.officialReferee!=="boolean")
        return {status:"invalid_input"};
      if (!event.officialReferee) return {status:"not_applicable",state:state};
      warnings[event.playerId]++;
      return {status:"applied",action:warnings[event.playerId]===1?"official_warning":"cancel_next_ball",
        playerId:event.playerId,state:Object.assign({},state,{warnings:warnings})};
    }
    if (event.type==="phone") return {status:"applied",action:"venue_rule",state:state};
    return {status:"invalid_input"};
  }

  function finiteNumber(value) {
    return typeof value === "number" && Number.isFinite(value);
  }

  function evaluateHandColorPoints(objects, pallino, toleranceM) {
    if (!Array.isArray(objects) || !pallino || typeof pallino !== "object") {
      return { status: "incomplete_measurement", reason: "objects_or_pallino_missing", scoreDeltas: [] };
    }
    var px = pallino.positionM && pallino.positionM.x;
    var py = pallino.positionM && pallino.positionM.y;
    var pr = pallino.radiusM;
    if (!finiteNumber(px) || !finiteNumber(py) || !finiteNumber(pr) || pr < 0 || pallino.inPlay === false && !(pallino.measurementOrigin && pallino.measurementOrigin.type === "hole_center")) {
      return { status: "incomplete_measurement", reason: "pallino_measurement_origin_missing", scoreDeltas: [] };
    }
    var tolerance = finiteNumber(toleranceM) && toleranceM >= 0 ? toleranceM : 0.000001;
    var distances = { "player-self": [], "player-opponent": [] };
    objects.forEach(function (object) {
      if (!object || object.kind !== "boccia" || object.thrown !== true || object.inPlay === false || object.burned === true) return;
      var playerId = object.ownerPlayerId;
      var x = object.positionM && object.positionM.x;
      var y = object.positionM && object.positionM.y;
      var radius = object.radiusM;
      if (!Object.prototype.hasOwnProperty.call(distances, playerId) || !finiteNumber(x) || !finiteNumber(y) || !finiteNumber(radius) || radius < 0) return;
      distances[playerId].push({ id: object.id, meters: Math.max(0, Math.hypot(x - px, y - py) - radius - pr) });
    });
    var nearest = {
      "player-self": distances["player-self"].length ? Math.min.apply(null, distances["player-self"].map(function (item) { return item.meters; })) : Infinity,
      "player-opponent": distances["player-opponent"].length ? Math.min.apply(null, distances["player-opponent"].map(function (item) { return item.meters; })) : Infinity
    };
    var nearestTie = finiteNumber(nearest["player-self"]) && finiteNumber(nearest["player-opponent"]) && Math.abs(nearest["player-self"] - nearest["player-opponent"]) <= tolerance;
    var winner = nearest["player-self"] + tolerance < nearest["player-opponent"] ? "player-self"
      : nearest["player-opponent"] + tolerance < nearest["player-self"] ? "player-opponent" : null;
    var other = winner === "player-self" ? "player-opponent" : "player-self";
    var winningDistances = winner ? distances[winner] : [];
    var count = winner ? (finiteNumber(nearest[other])
      ? winningDistances.filter(function (item) { return item.meters + tolerance < nearest[other]; }).length
      : winningDistances.length) : 0;
    var points = [0, 2, 4, 6, 10][Math.min(4, count)];
    var tiedAtBoundary = nearestTie || Boolean(winner && finiteNumber(nearest[other]) && winningDistances.some(function (item) { return Math.abs(item.meters - nearest[other]) <= tolerance; }));
    return {
      status: "applied",
      winnerPlayerId: winner,
      boccetteCount: count,
      points: points,
      nearestDistanceM: {
        "player-self": finiteNumber(nearest["player-self"]) ? nearest["player-self"] : null,
        "player-opponent": finiteNumber(nearest["player-opponent"]) ? nearest["player-opponent"] : null
      },
      tiedAtBoundary: tiedAtBoundary,
      requiresLowerRailAccosto: nearestTie,
      nearestTie: nearestTie,
      distancesByPlayer: distances
    };
  }

  function decideAccostoTurn(objects, pallino, remaining, lastPlayerId, toleranceM) {
    var measurement = evaluateHandColorPoints(objects, pallino, toleranceM);
    if (measurement.status !== "applied") return { status: "incomplete_measurement" };
    var a = "player-self", b = "player-opponent";
    if (!remaining || ![a,b].includes(lastPlayerId) ||
        ![a,b].every(function (id) { return Number.isInteger(remaining[id]) && remaining[id] >= 0; }))
      return { status: "invalid_input" };
    if (!remaining[a] && !remaining[b]) return { status: "applied", nextPlayerId: null, reason: "hand_complete", measurement: measurement };
    var next = measurement.tiedAtBoundary ? lastPlayerId :
      measurement.winnerPlayerId === a ? b : measurement.winnerPlayerId === b ? a :
      lastPlayerId === a ? b : a;
    if (!remaining[next]) next = next === a ? b : a;
    return { status: "applied", nextPlayerId: next, reason: measurement.tiedAtBoundary ? "last_player_on_tie" : "closest_ball", measurement: measurement };
  }

  function validate(context, report) {
    var errors = [];
    if (!context || typeof context !== "object") errors.push("context mancante");
    if (!report || typeof report !== "object") errors.push("physicsReport mancante");
    if (errors.length) return errors;
    if (typeof context.shotId !== "string" || !context.shotId) errors.push("shotId mancante");
    if (context.phase !== "ordinary_play" && context.phase !== "initial_bocciata") errors.push("phase non supportata");
    if (context.phase === "initial_bocciata" && (!context.acchitoSide || !["high-left", "high-right"].includes(context.acchitoSide))) errors.push("acchitoSide deve indicare una buca alta");
    if (context.phase === "initial_bocciata" && typeof context.initialBocciataValid !== "boolean") errors.push("initialBocciataValid deve essere booleano");
    if (typeof context.shooterPlayerId !== "string" || !context.shooterPlayerId) errors.push("shooterPlayerId mancante");
    if (typeof context.opponentPlayerId !== "string" || !context.opponentPlayerId) errors.push("opponentPlayerId mancante");
    if (context.shooterPlayerId === context.opponentPlayerId) errors.push("i due giocatori devono essere distinti");
    if (typeof context.shotBallId !== "string" || !context.shotBallId) errors.push("shotBallId mancante");
    if (!context.objectsBefore || !Array.isArray(context.objectsBefore)) errors.push("objectsBefore deve essere una lista");
    if (!context.table || !Array.isArray(context.table.pockets)) errors.push("geometria delle buche mancante");
    if (context.table && Array.isArray(context.table.pockets)) {
      if (context.table.pockets.length !== 6) errors.push("la tavola deve avere sei buche");
      if (context.table.pockets.some(function (hole) { return !hole || typeof hole.id !== "string" || !hole.positionM || !finiteNumber(hole.positionM.x) || !finiteNumber(hole.positionM.y) || !finiteNumber(hole.radiusM); })) errors.push("definizione buca non valida");
    }
    if (report.shotId !== context.shotId) errors.push("shotId del rapporto fisico non coincide");
    if (!Array.isArray(report.events)) errors.push("events deve essere una lista");
    if (report.pointAwards !== undefined && !Array.isArray(report.pointAwards)) errors.push("pointAwards deve essere una lista");
    if (errors.length) return errors;

    if (context.objectsBefore.some(function (item) { return !item || typeof item !== "object" || typeof item.id !== "string" || !item.id; })) errors.push("oggetto snapshot non valido");
    if (errors.length) return errors;
    var objectIds = new Set(context.objectsBefore.map(function (item) { return item.id; }));
    if (objectIds.size !== context.objectsBefore.length || objectIds.has(undefined)) errors.push("ID oggetto mancanti o duplicati nello snapshot");
    var shotBall = context.objectsBefore.find(function (item) { return item.id === context.shotBallId; });
    if (!shotBall || shotBall.kind !== "boccia" ||
        (context.wrongColor === true ? shotBall.ownerPlayerId !== context.opponentPlayerId : shotBall.ownerPlayerId !== context.shooterPlayerId))
      errors.push("la boccetta tirata non appartiene al colore dichiarato");
    context.objectsBefore.forEach(function (item) {
      if (!["boccia", "pallino", "birillo"].includes(item.kind)) errors.push("tipo oggetto non supportato: " + item.id);
      if (!item.positionM || !finiteNumber(item.positionM.x) || !finiteNumber(item.positionM.y)) errors.push("posizione iniziale non valida: " + item.id);
      if (!finiteNumber(item.radiusM) || item.radiusM < 0) errors.push("raggio oggetto non valido: " + item.id);
    });
    if (errors.length) return errors;
    var eventIds = new Set();
    var sequences = new Set();
    var terminalByObject = new Set();
    var fallenPinIds = new Set();
    var settledEvent = null;
    var settledCount = 0;
    report.events.forEach(function (event) {
      if (!event || event.shotId !== context.shotId) {
        errors.push("evento senza shotId valido");
        return;
      }
      if (typeof event.eventId !== "string" || eventIds.has(event.eventId)) errors.push("eventId mancante o duplicato");
      eventIds.add(event.eventId);
      if (!finiteNumber(event.sequence) || sequences.has(event.sequence)) errors.push("sequence mancante o duplicata");
      sequences.add(event.sequence);
      if (!finiteNumber(event.timeSeconds) || event.timeSeconds < 0) errors.push("timeSeconds non valido");
      if (event.type === "shot_settled") { settledEvent = event; settledCount++; }
      if (event.type === "pin_fallen") {
        if (!context.objectsBefore.some(function (item) { return item.id === event.pinId && item.kind === "birillo"; })) errors.push("caduta riferita a un birillo sconosciuto");
        if (fallenPinIds.has(event.pinId)) errors.push("birillo abbattuto più volte nello stesso tiro: " + event.pinId);
        fallenPinIds.add(event.pinId);
      }
      if (event.type === "pocketed" || event.type === "out_of_field") {
        if (!objectIds.has(event.objectId)) errors.push("evento riferito a un oggetto assente nello snapshot");
        if (terminalByObject.has(event.objectId)) errors.push("oggetto con più esiti terminali nello stesso tiro");
        terminalByObject.add(event.objectId);
      }
      if (event.type === "pocketed" && !context.table.pockets.some(function (hole) { return hole.id === event.holeId; })) {
        errors.push("pocketed riferito a una buca sconosciuta");
      }
      if (event.type === "collision" && (!objectIds.has(event.aId) || !objectIds.has(event.bId))) errors.push("collision riferita a un oggetto assente nello snapshot");
    });
    if (settledCount > 1) errors.push("più eventi shot_settled nello stesso tiro");
    var orderedEvents = report.events.filter(Boolean).slice().sort(function (a, b) { return a.sequence - b.sequence; });
    var previousTime = -1;
    orderedEvents.forEach(function (event) {
      if (finiteNumber(event.timeSeconds) && event.timeSeconds < previousTime) errors.push("ordine temporale incoerente con sequence");
      if (finiteNumber(event.timeSeconds)) previousTime = event.timeSeconds;
    });
    if (errors.length) return errors;
    var awardedSources = new Set();
    if (report.pointAwards) report.pointAwards.forEach(function (award) {
      if (!award || !finiteNumber(award.points) || award.points < 0 || Math.floor(award.points) !== award.points) errors.push("pointAward non valido");
      else if (award.beneficiaryPlayerId !== context.shooterPlayerId && award.beneficiaryPlayerId !== context.opponentPlayerId) errors.push("beneficiario punti non riconosciuto");
      else if (award.sourceEventIds !== undefined && !Array.isArray(award.sourceEventIds)) errors.push("sourceEventIds deve essere una lista");
      else (award.sourceEventIds || []).forEach(function (id) {
        if (awardedSources.has(id)) errors.push("evento conteggiato più volte nei punti: " + id);
        awardedSources.add(id);
      });
    });
    var finalObjects = report.finalObjects || (settledEvent && settledEvent.objects);
    if (!Array.isArray(finalObjects)) errors.push("stato finale degli oggetti mancante");
    if (settledEvent && !finiteNumber(settledEvent.simulationDurationSeconds)) errors.push("durata della simulazione mancante nell’evento shot_settled");
    if (Array.isArray(finalObjects)) {
      if (finalObjects.some(function (item) { return !item || typeof item !== "object" || typeof item.id !== "string"; })) errors.push("oggetto nello stato finale non valido");
      if (errors.length) return errors;
      var finalById = new Map(finalObjects.map(function (item) { return [item.id, item]; }));
      var finalIds = new Set(finalById.keys());
      if (finalIds.size !== finalObjects.length) errors.push("ID duplicati nello stato finale");
      if (finalObjects.length !== context.objectsBefore.length) errors.push("numero di oggetti nello stato finale non coincide con lo snapshot");
      context.objectsBefore.forEach(function (object) {
        if (!finalIds.has(object.id)) errors.push("oggetto assente nello stato finale: " + object.id);
      });
      finalObjects.forEach(function (item) {
        if (item.inPlay && (!item.positionM || !finiteNumber(item.positionM.x) || !finiteNumber(item.positionM.y))) errors.push("posizione finale non valida: " + item.id);
      });
      report.events.forEach(function (event) {
        if (event.type !== "pocketed" && event.type !== "out_of_field") return;
        var finalObject = finalById.get(event.objectId);
        var expectedOutcome = event.type === "pocketed" ? "pocketed" : "out_of_field";
        if (!finalObject || finalObject.inPlay !== false || finalObject.finalOutcome !== expectedOutcome) errors.push("esito finale incoerente per " + event.objectId);
        if (event.type === "pocketed" && finalObject && finalObject.holeId !== event.holeId) errors.push("holeId incoerente nello stato finale");
      });
    }
    context.objectsBefore.forEach(function (object) {
      if (object.kind === "boccia" && object.ownerPlayerId !== context.shooterPlayerId && object.ownerPlayerId !== context.opponentPlayerId) errors.push("proprietario boccia non riconosciuto: " + object.id);
    });
    var hasPallinoOutcome = report.events.some(function (event) {
      var object = context.objectsBefore.find(function (item) { return item.id === event.objectId; });
      return object && object.kind === "pallino" && (event.type === "pocketed" || event.type === "out_of_field");
    });
    if (hasPallinoOutcome) {
      if (Array.isArray(context.penaltySpots) && context.penaltySpots.some(function (spot) { return !spot || typeof spot.id !== "string"; })) errors.push("definizione penitenza non valida");
      if (errors.length) return errors;
      if (!Array.isArray(context.penaltySpots) || context.penaltySpots.length !== 4) errors.push("devono essere fornite esattamente quattro penitenze");
      var spotIds = new Set((context.penaltySpots || []).map(function (spot) { return spot.id; }));
      if (!Array.isArray(context.penaltySpots) || context.penaltySpots.length !== 4 || spotIds.size !== 4) errors.push("devono essere fornite esattamente quattro penitenze distinte");
      ["high", "center-high", "center-low", "low"].forEach(function (id) {
        if (!spotIds.has(id)) errors.push("penitenza mancante: " + id);
      });
      (context.penaltySpots || []).forEach(function (spot) {
        if (!spot.positionM || !finiteNumber(spot.positionM.x) || !finiteNumber(spot.positionM.y)) errors.push("coordinate penitenza non valide: " + spot.id);
      });
      report.events.filter(function (event) {
        var object = context.objectsBefore.find(function (item) { return item.id === event.objectId; });
        return object && object.kind === "pallino" && event.type === "pocketed";
      }).forEach(function (event) {
        var hole = context.table.pockets.find(function (item) { return item.id === event.holeId; });
        if (!hole || !["high", "central", "low"].includes(hole.category)) errors.push("categoria della buca del pallino mancante o non valida");
      });
      if (report.events.some(function (event) {
        var object = context.objectsBefore.find(function (item) { return item.id === event.objectId; });
        return object && object.kind === "pallino" && event.type === "out_of_field";
      }) && !context.table.pockets.some(function (hole) { return hole.id === "high-left"; })) errors.push("buca high-left richiesta per pallino uscito");
    }
    return errors;
  }

  function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function resolveOfficiatingReview(kind, facts) {
    if(kind==="dispute"&&facts?.directorDecision!=null)
      return {status:"applied",decision:facts.directorDecision,recordRequired:true};
    if(kind==="dispute")return {status:"director_required"};
    if(kind==="unlisted_combination")return {status:"director_required",recordRequired:true};
    if(kind==="official_score"&&facts?.refereeRecorded===true)
      return {status:"applied",score:facts.score,source:"referee_report"};
    return {status:"invalid_input"};
  }

  // Regola privata per il gioco mobile quando entrambi raggiungono la soglia.
  function decideDigitalMatchTie(score, target) {
    if(!score||!Number.isInteger(target)||target<1||
      ![score.red,score.white].every(n=>Number.isInteger(n)&&n>=target))
      return {status:"invalid_input"};
    return {status:"applied",winner:score.red===score.white?"draw":score.red>score.white?"red":"white",
      reason:"politica_digitale_soglia_simultanea"};
  }

  function initialBocciataPenaltyAction(context, report) {
    var spots = context.penaltySpots;
    var order = PENALTY_ORDER_HIGH_TO_LOW;
    var finalObjects = report.finalObjects;
    if (!Array.isArray(spots) || spots.length !== 4 || !Array.isArray(finalObjects)) {
      return { status: "needs_rule_policy", reason: "dati_penitenze_o_posizioni_finali_mancanti" };
    }
    var boccette = finalObjects.filter(function (object) {
      return object && object.kind === "boccia" && object.inPlay !== false && object.positionM &&
        finiteNumber(object.positionM.x) && finiteNumber(object.positionM.y);
    });
    for (var i = 0; i < order.length; i++) {
      var spot = spots.find(function (item) { return item && item.id === order[i]; });
      if (!spot || !spot.positionM || !finiteNumber(spot.positionM.x) || !finiteNumber(spot.positionM.y)) {
        return { status: "needs_rule_policy", reason: "definizione_penitenze_incompleta" };
      }
      var occupied = boccette.some(function (ball) {
        var ballRadius = finiteNumber(ball.radiusM) && ball.radiusM >= 0 ? ball.radiusM : 0.028575;
        var spotRadius = finiteNumber(spot.occupancyRadiusM) && spot.occupancyRadiusM >= 0 ? spot.occupancyRadiusM : 0;
        return distance(ball.positionM, spot.positionM) <= ballRadius + spotRadius + 1e-9;
      });
      if (!occupied) {
        return { status: "ready", action: { type: "place_on_penalty", objectId: context.pallinoId, penaltySpotId: spot.id, positionM: spot.positionM } };
      }
    }
    var pallinoBefore = context.objectsBefore.find(function (object) { return object && object.id === context.pallinoId; });
    var origin = pallinoBefore && pallinoBefore.measurementOrigin;
    if (origin && origin.type === "hole_center" && typeof origin.holeId === "string" && pallinoBefore.positionM &&
        finiteNumber(pallinoBefore.positionM.x) && finiteNumber(pallinoBefore.positionM.y)) {
      return { status: "ready", action: { type: "remain_in_hole_until_hand_end", objectId: context.pallinoId, holeId: origin.holeId, positionM: pallinoBefore.positionM } };
    }
    return { status: "needs_rule_policy", reason: "penitenze_occupate_e_origine_del_pallino_non_definita" };
  }

  function isArticle5CFirstShot(context, events) {
    if (!context || !Array.isArray(context.objectsBefore) || !context.table || !finiteNumber(context.table.lengthM) || !Array.isArray(events)) return false;
    var shotBallId = context.shotBallId;
    var ordered = events.filter(function (event) {
      return event && (event.type === "collision" || event.type === "rail_contact");
    }).slice().sort(function (a, b) {
      var timeA = finiteNumber(a.timeSeconds) ? a.timeSeconds : Infinity;
      var timeB = finiteNumber(b.timeSeconds) ? b.timeSeconds : Infinity;
      return timeA - timeB || (a.sequence || 0) - (b.sequence || 0);
    });
    var firstObjectContact = ordered.find(function (event) {
      return event.type === "collision" && (event.aId === shotBallId || event.bId === shotBallId);
    });
    if (!firstObjectContact) return false;
    var isTargetA = firstObjectContact.aId === shotBallId;
    var targetKind = isTargetA ? firstObjectContact.bKind : firstObjectContact.aKind;
    if (targetKind !== "boccia" && targetKind !== "pallino") return false;
    var firstTime = finiteNumber(firstObjectContact.timeSeconds) ? firstObjectContact.timeSeconds : Infinity;
    var railBeforeFirst = ordered.some(function (event) {
      if (event.type !== "rail_contact" || event.objectId !== shotBallId) return false;
      if (event.timeSeconds < firstTime) return true;
      return event.timeSeconds === firstTime && (event.sequence || 0) < (firstObjectContact.sequence || 0);
    });
    if (railBeforeFirst) return false;
    var targetId = isTargetA ? firstObjectContact.bId : firstObjectContact.aId;
    var target = context.objectsBefore.find(function (object) { return object.id === targetId; });
    return Boolean(target && target.positionM && finiteNumber(target.positionM.y) && finiteNumber(target.radiusM) &&
      target.positionM.y - target.radiusM >= context.table.lengthM / 2);
  }

  function evaluateArticle5Pins(context, events, fallenPins, options) {
    options=options||{};
    var ordered=events.slice().sort(function(a,b){return a.sequence-b.sequence;});
    var before=context.objectsBefore||[];
    var byId=new Map(before.map(function(o){return [o.id,o];}));
    var shot=context.shotBallId,shooter=context.shooterPlayerId,opponent=context.opponentPlayerId;
    var falls=ordered.filter(function(e){return e.type==="pin_fallen";});
    var whiteCount=fallenPins.filter(function(p){return p.key==="white";}).length;
    var castle=before.filter(function(o){return o.kind==="birillo";});
    var full=castle.length===5&&castle.every(function(o){return o.standing&&!o.offTable;});
    function ballContact(e){
      if(e.type!=="collision")return null;
      var id=e.aId===shot?e.bId:e.bId===shot?e.aId:null;
      var target=byId.get(id);
      return target&&["boccia","pallino"].includes(target.kind)?target:null;
    }
    function rootCause(fall,seen){
      if(!fall||seen.has(fall.pinId))return null;
      seen.add(fall.pinId);
      if(fall.causeType==="ball")return fall.causedByObjectId;
      if(fall.causeType==="pin"){
        var parent=falls.find(function(f){return f.pinId===fall.causedByObjectId&&f.sequence<=fall.sequence;});
        return rootCause(parent,seen);
      }
      return null;
    }
    return fallenPins.map(function(pin){
      var fall=falls.find(function(f){return f.pinId===pin.id;});
      var prior=fall?ordered.filter(function(e){return e.sequence<fall.sequence;}):[];
      var first=prior.find(ballContact);
      var top=prior.find(function(e){return e.type==="rail_contact"&&e.objectId===shot&&e.railId==="top";});
      var upper=Boolean(top&&(!first||top.sequence<first.sequence));
      var firstTarget=first&&ballContact(first);
      var root=rootCause(fall,new Set());
      var pallinoCarom=Boolean(!upper&&firstTarget?.kind==="pallino"&&root&&root!==firstTarget.id&&
        byId.get(root)?.kind==="boccia"&&prior.some(function(e){
          return e.type==="collision"&&e.sequence>first.sequence&&
            ((e.aId===firstTarget.id&&e.bId===root)||(e.bId===firstTarget.id&&e.aId===root));
        }));
      var highSpot=(context.penaltySpots||[]).find(function(s){return s.id==="center-high";});
      var highLimit=highSpot?.positionM?.y;
      var pallinoBeyondHigh=pallinoCarom&&finiteNumber(highLimit)&&firstTarget.positionM.y>highLimit;
      var prima=Boolean(pallinoCarom&&!pallinoBeyondHigh||
        !upper&&firstTarget&&firstTarget.positionM.y-firstTarget.radiusM>=context.table.lengthM/2&&root===firstTarget.id);
      var hitAfter=upper&&first&&first.sequence>top.sequence;
      var owner=fall?.causeOwnerPlayerId||pin.causeOwnerPlayerId;
      var against=prima||options.ownPinChainPenalty||upper&&!hitAfter||owner===shooter;
      var points=(pin.key==="white"?2:whiteCount===0&&full?5:4)+(upper?1:0);
      return {pin:pin,playerId:against?opponent:shooter,points:points,
        reason:"birillo_"+pin.key+(upper?"_articolo_5A_sponda_alta":"")+(prima?"_articolo_5C_tiro_di_prima":""),
        upperRailBonus:upper,article5C:prima,sourceEventId:fall?.eventId||null,rootObjectId:root};
    });
  }

  // Art. 5.E/G/H/I: una sede occupata sospende il birillo, uno spostamento
  // senza caduta conserva la posizione fino a una verifica consentita.
  function decidePinPlacement(pin,home,balls,{reason="turn"}={}){
    if(!home||!Array.isArray(balls))return {action:"invalid"};
    var occupied=balls.some(function(b){return b.inPlay&&!b.burned&&
      Math.hypot(b.x-home.x,b.y-home.y)<b.r+home.r;});
    if(!pin)return {action:occupied?"suspend":"restore"};
    if(occupied&&(!pin.standing||pin.offTable))return {action:"suspend"};
    if(pin.standing&&!pin.offTable){
      if(reason==="new_hand"||reason==="after_fall")return occupied?{action:"suspend"}:{action:"restore"};
      return {action:"keep"};
    }
    return occupied?{action:"suspend"}:{action:"restore"};
  }

  function canRequestPinCheck(phase,afterFall){
    return phase==="new_hand"||Boolean(afterFall&&phase==="after_fall");
  }
  function decidePinFall({tilted=false,hitAgain=false,spontaneous=false}={}){
    return tilted&&spontaneous&&!hitAgain?{count:false,restore:true}:{count:true,restore:false};
  }

  function awardsFor(report, context) {
    return (report.pointAwards || []).map(function (award) {
      return {
        playerId: award.beneficiaryPlayerId,
        points: award.points,
        reason: award.reason || "punti del tiro",
        sourceEventIds: (award.sourceEventIds || []).slice()
      };
    });
  }

  function isDirectSameSideHighPocket(context, events) {
    var shotBallPocket = events.find(function (event) {
      return event.type === "pocketed" && event.objectId === context.shotBallId;
    });
    if (!shotBallPocket) return false;
    var hole = context.table.pockets.find(function (item) { return item.id === shotBallPocket.holeId; });
    var interveningObjectCollision = events.some(function (event) {
      return event.type === "collision" && event.timeSeconds <= shotBallPocket.timeSeconds &&
        (event.aId === context.shotBallId || event.bId === context.shotBallId) &&
        event.aKind !== "rail" && event.bKind !== "rail";
    });
    return Boolean(hole && hole.category === "high" && hole.id === context.acchitoSide && !interveningObjectCollision);
  }

  function addPocketActions(out, events, snapshotById) {
    events.forEach(function (event) {
      if (event.type !== "pocketed" && event.type !== "out_of_field") return;
      var object = snapshotById.get(event.objectId);
      if (!object || object.kind === "birillo" || object.kind === "pallino") return;
      out.objectActions.push(event.type === "pocketed"
        ? { type: "keep_pocketed", objectId: event.objectId, holeId: event.holeId, sourceEventId: event.eventId }
        : { type: "remove_from_play", objectId: event.objectId, sourceEventId: event.eventId });
    });
  }

  // Art. 6.G–H: correzioni fondate su osservazioni esplicite del bordo.
  function applyArticle6Observations(context, report) {
    if (!Array.isArray(report?.article6Observations) || !report.article6Observations.length) return { report, actions: [] };
    var events = report.events.slice(), finalObjects = report.finalObjects?.map(function (o) { return Object.assign({}, o); });
    if (!finalObjects) return { error: "articolo_6_stato_finale_mancante" };
    var actions = [], removed = new Set(), seen = new Set();
    for (var observation of report.article6Observations) {
      var terminal = events.find(function (e) { return e.eventId === observation.eventId; });
      var object = context.objectsBefore.find(function (o) { return o.id === terminal?.objectId; });
      var final = finalObjects.find(function (o) { return o.id === object?.id; });
      if (!terminal || !object || !final || !["boccia","pallino"].includes(object.kind) || seen.has(object.id))
        return { error: "articolo_6_osservazione_non_valida" };
      seen.add(object.id);
      var position = observation.positionM;
      if (!position || !finiteNumber(position.x) || !finiteNumber(position.y)) return { error: "articolo_6_posizione_mancante" };
      var restore = observation.kind === "fell_after_settled" && terminal.type === "pocketed" &&
        finiteNumber(observation.settledAtSeconds) && finiteNumber(observation.fellAtSeconds) &&
        observation.settledAtSeconds >= 0 && observation.fellAtSeconds > observation.settledAtSeconds &&
        observation.wasStationaryOnRim === true && terminal.timeSeconds >= observation.fellAtSeconds;
      var wedged = observation.kind === "wedged" && object.kind === "boccia" && terminal.type === "pocketed" &&
        typeof observation.touchesCloth === "boolean";
      var returned = observation.kind === "rail_return" && terminal.type === "out_of_field" &&
        observation.ranOnRail === true && observation.returnedToCloth === true && observation.externalHelp === false;
      if (restore || (wedged && observation.touchesCloth) || returned) {
        removed.add(terminal.eventId);
        Object.assign(final, { inPlay: true, positionM: { x: position.x, y: position.y }, finalOutcome: "in_play", holeId: null });
        actions.push({ type: "restore_on_cloth", objectId: object.id, positionM: final.positionM, sourceEventId: terminal.eventId });
      } else if (!(wedged && !observation.touchesCloth)) return { error: "articolo_6_condizioni_non_valide" };
    }
    var awards = report.pointAwards || [];
    if (awards.some(function (a) {
      var ids = a.sourceEventIds || [];
      return ids.some(function (id) { return removed.has(id); }) && ids.some(function (id) { return !removed.has(id); });
    })) return { error: "articolo_6_punti_con_fonti_miste" };
    return { actions: actions, report: Object.assign({}, report, {
      events: events.filter(function (e) { return !removed.has(e.eventId); }),
      finalObjects: finalObjects,
      pointAwards: awards.filter(function (a) { return !(a.sourceEventIds || []).some(function (id) { return removed.has(id); }); })
    }) };
  }

  function resolvePallino(out, context, events, finalObjects, snapshotById) {
    var pallino = snapshotById.get(context.pallinoId) || context.objectsBefore.find(function (item) { return item.kind === "pallino"; });
    if (!pallino) return;
    var event = events.find(function (item) {
      return item.objectId === pallino.id && (item.type === "pocketed" || item.type === "out_of_field");
    });
    if (!event) return;

    var isOut = event.type === "out_of_field";
    var hole = isOut
      ? context.table.pockets.find(function (item) { return item.id === "high-left"; })
      : context.table.pockets.find(function (item) { return item.id === event.holeId; });
    if (!hole) {
      out.status = "needs_rule_policy";
      out.reason = "pallino_hole_geometry_missing";
      out.notes.push("Per la ricollocazione serve la geometria della buca, inclusa high-left per il caso di uscita.");
      return;
    }

    var allSpots = context.penaltySpots;
    if (!Array.isArray(allSpots) || allSpots.length !== 4) {
      out.status = "needs_rule_policy";
      out.reason = "penalty_spots_missing";
      out.notes.push("Il regolamento richiede di controllare tutte e quattro le penitenze.");
      return;
    }
    var finalById = new Map((finalObjects || []).map(function (item) { return [item.id, item]; }));
    function occupied(spot) {
      return context.objectsBefore.some(function (object) {
        if (object.kind !== "boccia" || object.id === pallino.id) return false;
        var finalObject = finalById.get(object.id);
        if (!finalObject || finalObject.inPlay === false || finalObject.positionM == null) return false;
        var radius = finiteNumber(object.radiusM) ? object.radiusM : 0;
        var spotRadius = finiteNumber(spot.occupancyRadiusM) ? spot.occupancyRadiusM : 0;
        return distance(finalObject.positionM, spot.positionM) <= radius + spotRadius + 1e-9;
      });
    }
    var highHole = hole.category === "high";
    var targetSpotId = highHole ? "high" : "low";
    var target = allSpots.find(function (spot) { return spot.id === targetSpotId; });
    if (!target) {
      out.status = "needs_rule_policy";
      out.reason = "target_penalty_spot_missing";
      out.notes.push("Manca la penitenza di destinazione prevista dall’articolo 6.E.");
      return;
    }

    var order = highHole ? PENALTY_ORDER_HIGH_TO_LOW : PENALTY_ORDER_LOW_TO_HIGH;
    var start = order.indexOf(targetSpotId);
    var candidates = order.slice(start).map(function (id) {
      return allSpots.find(function (spot) { return spot.id === id; });
    }).filter(Boolean);
    var free = candidates.find(function (spot) { return !occupied(spot); });
    if (free) {
      out.objectActions.push({ type: "place_on_penalty", objectId: pallino.id, penaltySpotId: free.id, positionM: free.positionM, sourceEventId: event.eventId });
      return;
    }

    var originHole = isOut
      ? context.table.pockets.find(function (item) { return item.id === "high-left"; })
      : hole;
    out.objectActions.push({ type: "remain_in_hole_until_hand_end", objectId: pallino.id, holeId: originHole.id, positionM: originHole.positionM, sourceEventId: event.eventId });
    out.measurementOrigin = { type: "hole_center", holeId: originHole.id, positionM: originHole.positionM };
  }

  // Art. 4.F: il primo contatto diretto della boccia giocata.
  function article4FInvalidBodyContact(target,targetPosition,objects,mid,shotId){
    if(target.kind!=="boccia"&&target.kind!=="pallino")return false;
    if(targetPosition.y+target.radiusM<=mid)return true;
    if(target.kind!=="boccia")return false;
    // Estensione del corpo unico alle bocce dello stesso colore collegate.
    var pending=[{object:target,position:targetPosition}],seen=new Set([target.id,shotId]);
    while(pending.length){
      var current=pending.pop();
      for(var i=0;i<objects.length;i++){
        var other=objects[i];
        if(seen.has(other.id)||other.kind!=="boccia"||other.inPlay===false||
          other.ownerPlayerId!==target.ownerPlayerId||!other.positionM)continue;
        var dx=current.position.x-other.positionM.x,dy=current.position.y-other.positionM.y;
        if(Math.hypot(dx,dy)>current.object.radiusM+other.radiusM+1e-6)continue;
        if(other.positionM.y+other.radiusM<=mid)return true;
        seen.add(other.id);pending.push({object:other,position:other.positionM});
      }
    }
    return false;
  }
  function classifyArticle4F(context, events) {
    if(context.phase!=="ordinary_play")return null;
    var objects=new Map(context.objectsBefore.map(function(o){return [o.id,o];}));
    var shot=context.shotBallId,mid=context.table.lengthM/2;
    if(!finiteNumber(mid)||mid<=0)return null;
    var ordered=events.slice().sort(function(a,b){return a.sequence-b.sequence;});
    for(var i=0;i<ordered.length;i++){
      var e=ordered[i],target;
      if((e.type==="collision"&&(e.aId===shot||e.bId===shot))||
        (e.type==="rail_contact"&&e.objectId===shot)){
        var frame=(context.contactFrames||[]).find(function(f){return Math.abs(f.timeSeconds-e.timeSeconds)<=1e-8;});
        var positions=new Map((frame?.positions||[]).map(function(p){return [p.id,p.positionM];}));
        var atContact=context.objectsBefore.map(function(o){return positions.has(o.id)?Object.assign({},o,{positionM:positions.get(o.id)}):o;});
        // Tutti i contatti diretti dello stesso istante precedono la decisione.
        for(var j=i;j<ordered.length&&Math.abs(ordered[j].timeSeconds-e.timeSeconds)<=1e-8;j++){
          var hit=ordered[j];
          if(hit.type==="rail_contact"&&hit.objectId===shot){
            var rail=String(hit.railId||"").toLowerCase();
            if(["left","right"].includes(rail)&&hit.positionM&&finiteNumber(hit.positionM.y)&&hit.positionM.y<mid)
              return {code:"article_4f_lower_side",eventId:hit.eventId};
            continue;
          }
          if(hit.type!=="collision"||(hit.aId!==shot&&hit.bId!==shot))continue;
          target=objects.get(hit.aId===shot?hit.bId:hit.aId);
          if(!target)continue;
          var targetContact=context.contactPositions&&context.contactPositions.find(function(c){
            return c.objectId===target.id&&Math.abs(c.timeSeconds-hit.timeSeconds)<=1e-8;
          });
          var targetPosition=positions.get(target.id)||targetContact?.positionM||target.positionM;
          if(article4FInvalidBodyContact(target,targetPosition,atContact,mid,shot))
            return {code:"article_4f_lower_object",eventId:hit.eventId};
        }
        return null;
      }
    }
    return null;
  }

  function classifyReleaseConditions(context){
    if(context.phase!=="ordinary_play"||!context.releaseConditions)return null;
    var c=context.releaseConditions;
    if(c.ballsMoving||c.pallinoMoving)return {code:"article_4g_antes_still"};
    if(c.pinsReady===false)return {code:"article_4j_pins_not_ready"};
    return null;
  }

  function classifyManualArticle4(context){
    if(context.phase!=="ordinary_play")return null;
    var code=context.manualArticle4;
    return ["A","B","C","D","E","H","I","L"].includes(code)?{code:"article_4_manual_"+code}:null;
  }

  // Art. 4.P: conta la causa della caduta e il percorso prima del contatto.
  function classifyArticle4P(context,events){
    if(context.phase!=="ordinary_play")return null;
    var objects=new Map(context.objectsBefore.map(function(o){return [o.id,o];}));
    var ordered=events.slice().sort(function(a,b){return a.sequence-b.sequence;});
    for(var i=0;i<ordered.length;i++){
      var fall=ordered[i];
      if(fall.type!=="pin_fallen"||fall.causeType!=="ball"||fall.causedByObjectId!==context.shotBallId)continue;
      var hit=ordered.findIndex(function(e,j){
        return j<=i&&e.type==="collision"&&
          ((e.aId===context.shotBallId&&e.bId===fall.pinId)||(e.bId===context.shotBallId&&e.aId===fall.pinId));
      });
      if(hit<0)continue;
      var valid=ordered.slice(0,hit).some(function(e){
        if(e.type==="rail_contact"&&e.objectId===context.shotBallId&&e.railId==="top")return true;
        if(e.type!=="collision")return false;
        var other=e.aId===context.shotBallId?e.bId:e.bId===context.shotBallId?e.aId:null;
        var target=objects.get(other);
        return target&&(target.kind==="boccia"||target.kind==="pallino");
      });
      if(!valid)return {code:"direct_pin"};
    }
    return null;
  }

  // Art. 4.K: conta il percorso della boccia, anche se poi torna indietro.
  function classifyArticle4K(context, path) {
    if(context.phase!=="ordinary_play"||!path||!finiteNumber(path.maxCenterYM)||
      !finiteNumber(path.radiusM)||path.radiusM<=0||!Array.isArray(path.contacts))return null;
    var mid=context.table.lengthM/2;
    if(!finiteNumber(mid)||mid<=0)return null;
    var objects=new Map(context.objectsBefore.map(function(o){return [o.id,o];}));
    var pallino=objects.get(context.pallinoId);
    var pallinoLow=pallino&&pallino.inPlay&&pallino.positionM.y+pallino.radiusM<=mid;
    var contacts=path.contacts.map(function(c){return objects.get(c.objectId)&&{object:objects.get(c.objectId),positionM:c.positionM};})
      .filter(function(c){return c&&c.object.inPlay&&c.positionM&&finiteNumber(c.positionM.y)&&
        (c.object.kind==="boccia"||c.object.kind==="pallino")&&c.positionM.y-c.object.radiusM>mid;});
    var upperRail=Array.isArray(path.rails)&&path.rails.includes("top");
    if(pallinoLow&&!upperRail&&!contacts.some(function(c){return c.object.kind==="boccia";}))
      return {code:"article_4k_pallino_lower"};
    if(path.maxCenterYM-path.radiusM>mid||contacts.length)return null;
    return {code:"article_4k_no_cross"};
  }

  function classifyArticle4O(context,events,path){
    if(context.phase!=="ordinary_play")return null;
    var objects=new Map(context.objectsBefore.map(function(o){return [o.id,o];}));
    var hit=events.find(function(e){
      if(e.type!=="collision"||(e.aId!==context.shotBallId&&e.bId!==context.shotBallId))return false;
      var other=objects.get(e.aId===context.shotBallId?e.bId:e.aId);
      return other&&(other.kind==="boccia"||other.kind==="pallino");
    });
    if(!hit)return null;
    var cloth=events.find(function(e){return e.type==="table_contact"&&e.objectId===context.shotBallId;});
    var clothTime=path&&Object.prototype.hasOwnProperty.call(path,"firstClothTime")?path.firstClothTime:cloth?.timeSeconds;
    if(clothTime===null||finiteNumber(clothTime)&&clothTime>=hit.timeSeconds)
      return {code:"article_4o_before_cloth"};
    return null;
  }

  function classifyArticle4N(context,path,finalObjects){
    if(context.phase!=="ordinary_play"||!Array.isArray(path?.contacts4N))return null;
    var touchedJaw=false,upperAfterJaw=false;
    for(var group of article4ContactGroups(path.contacts4N)){
      var types=group.map(function(c){return c.type;});
      var jaw=types.includes("jaw"),upper=types.includes("upper_rail")||types.includes("upper_object");
      var lower=types.includes("lower")||types.includes("lower_object");
      if(jaw&&upper)return {review:true};
      if(touchedJaw&&!upperAfterJaw&&types.includes("upper_rail")&&types.includes("upper_object"))
        return {review:true};
      if((jaw||touchedJaw&&!upperAfterJaw)&&lower&&(jaw||upper))return {review:true};
      if(!touchedJaw){if(jaw)touchedJaw=true;continue;}
      if(lower&&!upperAfterJaw)return {code:"article_4n_lower_return"};
      if(upper)upperAfterJaw=true;
    }
    // Caso illustrato a p. 15: dopo lo spigolo la boccia rimane sopra
    // senza un contatto valido, mentre il pallino è sotto.
    if(touchedJaw&&!upperAfterJaw){
      var pallino=context.objectsBefore.find(o=>o.id===context.pallinoId);
      var end=(finalObjects||[]).find(o=>o.id===context.shotBallId);
      var mid=context.table.lengthM/2;
      if(pallino?.positionM&&pallino.inPlay&&pallino.positionM.y+pallino.radiusM<=mid&&
        end?.inPlay&&end.positionM&&end.positionM.y-end.radiusM>mid)
        return {code:"article_4n_lower_return"};
    }
    return null;
  }

  function article4ContactGroups(contacts){
    // I vecchi rapporti senza tempi conservano l'ordine originale.
    var ordered=contacts.map(function(c,i){return {c:c,i:i};}).sort(function(a,b){
      return finiteNumber(a.c.timeSeconds)&&finiteNumber(b.c.timeSeconds)?a.c.timeSeconds-b.c.timeSeconds||a.i-b.i:a.i-b.i;
    }),groups=[];
    for(var entry of ordered){
      var c=entry.c,last=groups[groups.length-1];
      if(last&&finiteNumber(c.timeSeconds)&&finiteNumber(last[0].timeSeconds)&&Math.abs(c.timeSeconds-last[0].timeSeconds)<=1e-8)last.push(c);
      else groups.push([c]);
    }
    return groups;
  }

  function article4JawPointTransfer(context,path) {
    if(context.phase!=="ordinary_play"||!Array.isArray(path?.contacts4N))return false;
    let jaw=false,upperRail=false,upperObject=false;
    for(const group of article4ContactGroups(path.contacts4N)){
      const types=group.map(c=>c.type);
      if(types.includes("jaw")){jaw=true;continue;}
      if(!jaw)continue;
      if(types.includes("lower"))return false;
      if(types.includes("lower_object")&&!upperObject&&!upperRail)return false;
      if(types.includes("upper_rail")){upperRail=true;continue;}
      if(types.includes("upper_object")&&!upperRail)upperObject=true;
    }
    return upperObject;
  }

  // Art. 19 è una politica privata per combinazioni dichiarate fuori regolamento.
  // Non si applica a dati incompleti o a un caso già classificato.
  function resolveDigitalResidual(context,report) {
    const r=context?.residualReview;
    if(context?.digitalResidualPolicy!=="opponent_points"||!r||r.officialRulesExhausted!==true||
      r.factsComplete!==true||typeof r.reason!=="string"||!r.reason.trim()||
      !Array.isArray(r.eventIds)||!r.eventIds.length||
      !Array.isArray(report?.events)||!Array.isArray(r.disputedAwards)||
      ![context.shooterPlayerId,context.opponentPlayerId].every(id=>typeof id==="string"&&id)||
      context.shooterPlayerId===context.opponentPlayerId)return {status:"invalid_input"};
    const ids=new Set(report.events.map(e=>e.eventId));
    if(new Set(r.eventIds).size!==r.eventIds.length||r.eventIds.some(id=>!ids.has(id))||
      r.disputedAwards.some(a=>!Number.isInteger(a.points)||a.points<=0||
        !Array.isArray(a.sourceEventIds)||!a.sourceEventIds.length||
        a.sourceEventIds.some(id=>!r.eventIds.includes(id))))return {status:"invalid_input"};
    const out=resolution(context,"applied","articolo_19_politica_digitale");
    out.scoreDeltas=r.disputedAwards.map(a=>({playerId:context.opponentPlayerId,points:a.points,
      reason:"articolo_19_politica_digitale",sourceEventIds:a.sourceEventIds.slice()}));
    out.turn={nextPlayerId:context.opponentPlayerId,reason:"articolo_19_politica_digitale"};
    out.digitalPolicy={article:19,reason:r.reason,eventIds:r.eventIds.slice()};
    return out;
  }

  function evaluateShot(context, physicsReport) {
    // Solo una dichiarazione esplicita, con fatti completi, abilita la regola di casa.
    // La normale classificazione ufficiale mantiene sempre la precedenza.
    if(context?.residualReview){
      const clean={...context,residualReview:null};
      const official=evaluateShot(clean,physicsReport);
      if(official.status!=="needs_rule_policy"||official.reason!=="foul_resolution_not_formalized")
        return official;
      const residual=resolveDigitalResidual(context,physicsReport);
      if(residual.status!=="applied")return official;
      residual.objectActions=official.objectActions;
      return residual;
    }
    if (context?.rulesetId === "boccette-italiana-2024-25" && Array.isArray(physicsReport?.article6Observations)) {
      var observed = applyArticle6Observations(context, physicsReport);
      if (observed.error) return resolution(context, "invalid_input", observed.error);
      var evaluated = evaluateShot(context, Object.assign({}, observed.report, { article6Observations: undefined }));
      if (evaluated.status === "applied") evaluated.objectActions.push.apply(evaluated.objectActions, observed.actions);
      return evaluated;
    }
    var errors = validate(context, physicsReport);
    if (errors.length) {
      var invalid = resolution(context, "invalid_input", "invalid_physics_report");
      invalid.notes = errors;
      return invalid;
    }

    var out = resolution(context, "applied");
    var events = physicsReport.events.slice().sort(function (a, b) { return a.sequence - b.sequence; });
    var snapshotById = new Map(context.objectsBefore.map(function (item) { return [item.id, item]; }));
    var finalObjects = physicsReport.finalObjects || (events.find(function (event) { return event.type === "shot_settled"; }) || {}).objects || [];
    var pocketed = events.filter(function (event) { return event.type === "pocketed"; });
    var outOfField = events.filter(function (event) { return event.type === "out_of_field"; });
    var ballPockets = pocketed.filter(function (event) { return snapshotById.get(event.objectId).kind === "boccia"; });
    var ownPockets = ballPockets.filter(function (event) { return snapshotById.get(event.objectId).ownerPlayerId === context.shooterPlayerId; });
    var opponentPockets = ballPockets.filter(function (event) { return snapshotById.get(event.objectId).ownerPlayerId === context.opponentPlayerId; });
    var bocciaOuts = outOfField.filter(function (event) { return snapshotById.get(event.objectId).kind === "boccia"; });
    var pallinoEvent = events.find(function (event) {
      var object = snapshotById.get(event.objectId);
      return object && object.kind === "pallino" && (event.type === "pocketed" || event.type === "out_of_field");
    });
    var shotBallPocket = context.phase === "initial_bocciata" ? ballPockets.find(function (event) { return event.objectId === context.shotBallId; }) : null;
    var shotBallOut = context.phase === "initial_bocciata" ? bocciaOuts.find(function (event) { return event.objectId === context.shotBallId; }) : null;
    var hasOpeningLoss = Boolean(shotBallPocket || shotBallOut);
    var initialPointTransfer = context.phase === "initial_bocciata" &&
      (!context.initialBocciataValid || hasOpeningLoss || (context.initialBocciataValid && pallinoEvent && pallinoEvent.type === "out_of_field"));
    addPocketActions(out, events, snapshotById);

    var foul = physicsReport.foul || null;
    var manualFoul=!foul&&!physicsReport.advantageValidated&&context.rulesetId==="boccette-italiana-2024-25"?classifyManualArticle4(context):null;
    if(manualFoul)foul={kind:"ordinary",code:manualFoul.code};
    var releaseFoul=(!foul||foul.code==="direct_pin")&&!physicsReport.advantageValidated&&context.rulesetId==="boccette-italiana-2024-25"?classifyReleaseConditions(context):null;
    if(releaseFoul)foul={kind:"ordinary",code:releaseFoul.code};
    var article4O=!foul&&!physicsReport.advantageValidated&&context.rulesetId==="boccette-italiana-2024-25"?classifyArticle4O(context,events,physicsReport.shotPath):null;
    if(article4O)foul={kind:"ordinary",code:article4O.code};
    var article4F=!foul&&!physicsReport.advantageValidated&&context.rulesetId==="boccette-italiana-2024-25"?
        classifyArticle4F({...context,contactPositions:physicsReport.shotPath?.contacts,
          contactFrames:physicsReport.shotPath?.contactFrames},events):null;
    if(article4F)foul={kind:"ordinary",code:article4F.code};
    var article4N=!foul&&!physicsReport.advantageValidated&&context.rulesetId==="boccette-italiana-2024-25"?classifyArticle4N(context,physicsReport.shotPath,finalObjects):null;
    if(article4N?.review){
      var decision=context.article4NDecision, digital4N=false;
      // Politica privata: a parità temporale prevale il passaggio superiore.
      // Senza una politica esplicita il modulo conserva la richiesta arbitrale.
      if(!decision&&context.digitalArticle4NPolicy==="upper_first"){
        digital4N=true;
        var jawSeen=false,upperSeen=false,objectFirst=false;
        for(var contactGroup of article4ContactGroups(physicsReport.shotPath.contacts4N)){
          var contactTypes=contactGroup.map(function(c){return c.type;});
          if(contactTypes.includes("jaw"))jawSeen=true;
          if(!jawSeen)continue;
          if(contactTypes.includes("upper_object")&&!upperSeen&&!contactTypes.includes("upper_rail"))objectFirst=true;
          if(contactTypes.includes("upper_rail")||contactTypes.includes("upper_object"))upperSeen=true;
          if(!upperSeen&&(contactTypes.includes("lower")||contactTypes.includes("lower_object")))break;
        }
        decision=decision||(objectFirst?"transfer":upperSeen?"valid":"foul");
      }
      if(!["foul","valid","transfer"].includes(decision))return resolution(context,"needs_rule_policy","article_4n_simultaneous_review");
      article4N=decision==="foul"?{code:"article_4n_lower_return"}:null;
      context=Object.assign({},context,{article4NDecision:decision});
      if(digital4N)out.notes.push("Art. 4.N · criterio digitale per contatti simultanei.");
    }
    if(article4N)foul={kind:"ordinary",code:article4N.code};
    var article4K=!foul&&!physicsReport.advantageValidated&&context.rulesetId==="boccette-italiana-2024-25"?classifyArticle4K(context,physicsReport.shotPath):null;
    if(article4K)foul={kind:"ordinary",code:article4K.code};
    var article4P=!foul&&!physicsReport.advantageValidated&&context.rulesetId==="boccette-italiana-2024-25"?classifyArticle4P(context,events):null;
    if(article4P)foul={kind:"ordinary",code:article4P.code};
    if (foul) {
      if (foul.kind === "advantage") {
        var responsible=foul.actorPlayerId||context.shooterPlayerId;
        if(![context.shooterPlayerId,context.opponentPlayerId].includes(responsible))
          return resolution(context,"invalid_input","responsabile_vantaggio_non_valido");
        out.status = "pending_choice";
        out.reason = "opponent_advantage_choice_required";
        out.pendingDecision = {
          type: "advantage",
          playerId: responsible===context.shooterPlayerId?context.opponentPlayerId:context.shooterPlayerId,
          actorPlayerId: responsible,
          options: ["validate", "annul"],
          snapshotBeforeInfraction: foul.snapshotBeforeInfraction || context.objectsBefore,
          lastShotBallId: context.shotBallId
        };
        out.scoreDeltas = [];
        out.objectActions = [];
        return out;
      }
      if (foul.code === "direct_pin" || /^article_4_manual_[ABCDEHIL]$/.test(foul.code) || foul.code==="article_4g_antes_still" || foul.code==="article_4j_pins_not_ready" || foul.code==="article_4f_lower_object" || foul.code==="article_4f_lower_side" || foul.code==="article_4k_pallino_lower" || foul.code==="article_4k_no_cross" || foul.code==="article_4n_lower_return" || foul.code==="article_4o_before_cloth") {
        out.status = "applied";
        out.reason = foul.code==="direct_pin"?"articolo_4p_tiro_diretto_birillo":foul.code;
        out.scoreDeltas = [];
        out.objectActions = foul.code==="direct_pin"?[]:[{type:"annul_shot_ball",objectId:context.shotBallId},
          {type:"restore_to_snapshot",objects:context.objectsBefore}];
        out.turn = { nextPlayerId: context.shooterPlayerId, reason: "articolo_4_prosegue_giocatore_che_ha_commesso_fallo" };
        out.notes.push(foul.code.startsWith("article_4_manual_")?"Art. 4."+foul.code.slice(-1)+": fallo di gesto segnalato.":foul.code==="direct_pin"?"Art. 4.P: birillo abbattuto direttamente.":foul.code==="article_4g_antes_still"?"Art. 4.G: tiro prima dell'arresto.":foul.code==="article_4j_pins_not_ready"?"Art. 4.J: birilli non pronti.":foul.code==="article_4o_before_cloth"?"Art. 4.O: contatto con boccia o pallino prima del panno.":foul.code==="article_4n_lower_return"?"Art. 4.N: ritorno o contatto inferiore dopo lo spigolo della buca centrale.":foul.code.startsWith("article_4k_")?"Art. 4.K: superamento della mezzeria o contatto richiesto non valido.":"Art. 4.F: contatto diretto nel quadrato inferiore.");
        return out;
      }
      out.status = "needs_rule_policy";
      out.reason = "foul_resolution_not_formalized";
      out.scoreDeltas = [];
      out.objectActions = [];
      out.notes.push("È presente un fallo: prima di applicare i punti serve la classificazione e la conseguenza specifica dell’articolo 4.");
      return out;
    }

    var mixedColorPockets = context.phase === "ordinary_play" && ownPockets.length > 0 && opponentPockets.length > 0 && bocciaOuts.length === 0;
    var baseAwards = awardsFor(physicsReport, context);
    ballPockets.forEach(function (event) {
      baseAwards.push({
        playerId: context.shooterPlayerId,
        points: POCKET_VALUE,
        reason: "boccetta_in_buca",
        sourceEventIds: [event.eventId]
      });
    });
    bocciaOuts.forEach(function (event) {
      baseAwards.push({
        playerId: context.opponentPlayerId,
        points: POCKET_VALUE,
        reason: "boccetta_uscita_dal_campo",
        sourceEventIds: [event.eventId]
      });
    });

    if (mixedColorPockets) {
      out.notes.push("Lettura cumulativa degli artt. 6.A e 6.B: i punti sono validi, ma vengono assegnati all’avversario perché nello stesso tiro è caduta anche una boccia propria.");
    }
    if (context.phase === "initial_bocciata") {
      var directSameSideHighPocket = isDirectSameSideHighPocket(context, events);
      if (directSameSideHighPocket) {
        out.scoreDeltas = [{
          playerId: context.opponentPlayerId,
          points: POCKET_VALUE,
          reason: "bocciata_dacchito_buca_alta_lato_tiro",
          sourceEventIds: [shotBallPocket.eventId]
        }];
        out.notes.push("Applicata l’eccezione dell’art. 3.J: gli altri punti del tiro sono annullati.");
      } else if (initialPointTransfer) {
        out.scoreDeltas = baseAwards.map(function (award) {
          return Object.assign({}, award, { playerId: context.opponentPlayerId, reason: "acchito_punti_all_avversario:" + award.reason });
        });
      } else if (ownPockets.length > 0 || bocciaOuts.length > 0) {
        out.scoreDeltas = baseAwards.map(function (award) {
          return Object.assign({}, award, { playerId: context.opponentPlayerId, reason: "articolo_6_trasferisce_punti:" + award.reason });
        });
      } else {
        out.scoreDeltas = baseAwards;
      }
      if (hasOpeningLoss) {
        out.turn = {
          nextPlayerId: context.initialBocciataReply ? context.shooterPlayerId : context.opponentPlayerId,
          reason: context.initialBocciataReply ? "risposta_dacchito_persa_prosegue_stesso_giocatore" : "bocciata_dacchito_persa"
        };
      } else {
        out.turn = { nextPlayerId: null, reason: "turno_acchito_non_determinato_da_questa_regola" };
      }
      if (pallinoEvent && pallinoEvent.type === "out_of_field") {
        if (context.initialBocciataValid) {
          out.scoreDeltas = out.scoreDeltas.map(function (award) {
            return Object.assign({}, award, { playerId: context.opponentPlayerId });
          });
        }
      }
      if (context.initialBocciataReply && hasOpeningLoss) {
        out.reason = "articolo_6i_punto_non_preso";
        out.notes.push("Art. 6.I: il punto non è preso; continua il giocatore che ha appena perso la boccia.");
      }
    } else {
      var jawTransfer=context.rulesetId==="boccette-italiana-2024-25"&&
        (context.article4NDecision?context.article4NDecision==="transfer":article4JawPointTransfer(context,physicsReport.shotPath));
      var transferAllToOpponent = ownPockets.length > 0 || bocciaOuts.length > 0 || jawTransfer;
      out.scoreDeltas = baseAwards.map(function (award) {
        return transferAllToOpponent ? Object.assign({}, award, { playerId: context.opponentPlayerId,
          reason: (jawTransfer ? "articolo_4n_spigolo_trasferisce_punti:" : bocciaOuts.length ? "uscita_trasferisce_punti:" : "boccetta_propria_in_buca_trasferisce_punti:") + award.reason }) : award;
      });
      if (!transferAllToOpponent) {
        out.scoreDeltas = out.scoreDeltas.filter(function (award) { return award.points > 0; });
      }
      if (bocciaOuts.length) out.turn = { nextPlayerId: null, reason: "turno_ordinario_non_determinato_dall_articolo_6C" };
    }

    if (pallinoEvent) resolvePallino(out, context, events, finalObjects, snapshotById);
    if (out.status === "applied" && !out.turn.nextPlayerId) {
      out.turn = { nextPlayerId: null, reason: "turno_ordinario_da_determinare_dallo_stato_partita" };
    }
    return out;
  }

  function createMatchState(config) {
    if (!config || typeof config !== "object") throw new TypeError("config partita mancante");
    var playerAId = config.playerAId;
    var playerBId = config.playerBId;
    var targetScore = config.targetScore;
    if (typeof playerAId !== "string" || !playerAId || typeof playerBId !== "string" || !playerBId || playerAId === playerBId) {
      throw new TypeError("servono due ID giocatore distinti");
    }
    if (!Number.isInteger(targetScore) || targetScore < 1) throw new TypeError("targetScore deve essere un intero positivo");
    return {
      schemaVersion: "boccette-match-v1",
      rulesetId: "boccette-italiana-2024-25",
      phase: "opening_accosto",
      playerIds: [playerAId, playerBId],
      targetScore: targetScore,
      scoreByPlayerId: { [playerAId]: 0, [playerBId]: 0 },
      handNumber: 0,
      openingAccostoAttempt: 1,
      openingWinnerPlayerId: null,
      colorsByPlayerId: {},
      acchitoPlayerId: null,
      pendingDecision: null,
      history: []
    };
  }

  function resolveOpeningAccosto(state, attempts) {
    if (!state || state.schemaVersion !== "boccette-match-v1" || state.phase !== "opening_accosto") {
      return { status: "invalid_state", reason: "opening_accosto_not_expected", state: state || null };
    }
    if (!Array.isArray(attempts) || attempts.length !== 2) {
      return { status: "invalid_input", reason: "servono i due esiti dell’accosto", state: state };
    }
    var byPlayer = new Map(attempts.map(function (attempt) { return [attempt && attempt.playerId, attempt]; }));
    if (byPlayer.size !== 2 || state.playerIds.some(function (id) { return !byPlayer.has(id); })) {
      return { status: "invalid_input", reason: "ogni giocatore deve avere un solo esito", state: state };
    }
    var resolvedAttempts = state.playerIds.map(function (id) { return byPlayer.get(id); });
    if (resolvedAttempts.some(function (attempt) {
      return typeof attempt.valid !== "boolean" || (attempt.valid && !finiteNumber(attempt.distanceToLowerRailM)) ||
        (attempt.valid && attempt.distanceToLowerRailM < 0);
    })) {
      return { status: "invalid_input", reason: "esito valido: distanza dalla sponda bassa obbligatoria", state: state };
    }

    var next = Object.assign({}, state, { history: state.history.slice() });
    var entry = {
      event: "opening_accosto",
      attempt: state.openingAccostoAttempt,
      attempts: resolvedAttempts.map(function (attempt) {
        return { playerId: attempt.playerId, valid: attempt.valid, distanceToLowerRailM: attempt.valid ? attempt.distanceToLowerRailM : null };
      })
    };
    next.history.push(entry);
    var validAttempts = resolvedAttempts.filter(function (attempt) { return attempt.valid; });
    if (validAttempts.length === 0) {
      next.openingAccostoAttempt += 1;
      return { status: "repeat", reason: "entrambi_in_fallo_articolo_1C", state: next };
    }

    var winner;
    if (validAttempts.length === 1) {
      winner = validAttempts[0].playerId;
      entry.reason = "un_solo_accosto_valido_articolo_1B";
    } else {
      var first = validAttempts[0];
      var second = validAttempts[1];
      if (first.distanceToLowerRailM === second.distanceToLowerRailM) {
        next.openingAccostoAttempt += 1;
        return { status: "repeat", reason: "parita_accosto_politica_digitale", state: next };
      }
      winner = first.distanceToLowerRailM < second.distanceToLowerRailM ? first.playerId : second.playerId;
      entry.reason = "miglior_accosto_sponda_bassa_articolo_1A";
    }

    next.openingWinnerPlayerId = winner;
    next.phase = "opening_color_choice";
    next.pendingDecision = { type: "choose_opening_color", playerId: winner, options: ["red", "white"] };
    return { status: "pending_choice", reason: entry.reason, state: next, pendingDecision: next.pendingDecision };
  }

  function resolveLowerRailAccosto(state, attempts) {
    if (!state || state.schemaVersion !== "boccette-match-v1" || state.phase !== "lower_rail_accosto") {
      return { status: "invalid_state", reason: "lower_rail_accosto_not_expected", state: state || null };
    }
    if (!Array.isArray(attempts) || attempts.length !== 2) {
      return { status: "invalid_input", reason: "servono i due esiti dell’accosto", state: state };
    }
    var byPlayer = new Map(attempts.map(function (attempt) { return [attempt && attempt.playerId, attempt]; }));
    if (byPlayer.size !== 2 || state.playerIds.some(function (id) { return !byPlayer.has(id); })) {
      return { status: "invalid_input", reason: "ogni giocatore deve avere un solo esito", state: state };
    }
    var resolvedAttempts = state.playerIds.map(function (id) { return byPlayer.get(id); });
    if (resolvedAttempts.some(function (attempt) {
      return typeof attempt.valid !== "boolean" || (attempt.valid && (!finiteNumber(attempt.distanceToLowerRailM) || attempt.distanceToLowerRailM < 0));
    })) return { status: "invalid_input", reason: "esito valido: distanza dalla sponda bassa obbligatoria", state: state };

    var next = Object.assign({}, state, { history: state.history.slice() });
    var entry = {
      event: "lower_rail_accosto",
      attempt: state.lowerRailAccostoAttempt || 1,
      attempts: resolvedAttempts.map(function (attempt) {
        return { playerId: attempt.playerId, valid: attempt.valid, distanceToLowerRailM: attempt.valid ? attempt.distanceToLowerRailM : null };
      })
    };
    next.history.push(entry);
    var validAttempts = resolvedAttempts.filter(function (attempt) { return attempt.valid; });
    if (!validAttempts.length) {
      next.lowerRailAccostoAttempt = entry.attempt + 1;
      return { status: "repeat", reason: "entrambi_in_fallo_articolo_1C", state: next };
    }
    var winner;
    if (validAttempts.length === 1) {
      winner = validAttempts[0].playerId;
      entry.reason = "un_solo_accosto_valido_articolo_1B";
    } else if (Math.abs(validAttempts[0].distanceToLowerRailM - validAttempts[1].distanceToLowerRailM) <=
      (finiteNumber(state.measurementToleranceM) && state.measurementToleranceM >= 0 ? state.measurementToleranceM : 0.000001)) {
      next.lowerRailAccostoAttempt = entry.attempt + 1;
      return { status: "repeat", reason: "parita_accosto", state: next };
    } else {
      winner = validAttempts[0].distanceToLowerRailM < validAttempts[1].distanceToLowerRailM ? validAttempts[0].playerId : validAttempts[1].playerId;
      entry.reason = "miglior_accosto_sponda_bassa_articolo_1A";
    }
    next.lowerRailAccostoWinnerPlayerId = winner;
    next.acchitoPlayerId = winner;
    next.phase = "next_hand_acchito";
    next.handNumber = (next.handNumber || 1) + 1;
    next.pendingDecision = null;
    return { status: "applied", reason: entry.reason, state: next, winnerPlayerId: winner };
  }

  function chooseOpeningColor(state, playerId, color) {
    if (!state || state.schemaVersion !== "boccette-match-v1" || state.phase !== "opening_color_choice" || !state.pendingDecision) {
      return { status: "invalid_state", reason: "scelta_colore_non_attesa", state: state || null };
    }
    if (state.pendingDecision.playerId !== playerId) return { status: "invalid_player", reason: "scelta_spetta_al_vincitore_dell_accosto", state: state };
    if (color !== "red" && color !== "white") return { status: "invalid_choice", reason: "colore_non_valido", state: state };
    var opponentId = state.playerIds.find(function (id) { return id !== playerId; });
    var next = Object.assign({}, state, {
      phase: "pallino_acchito",
      handNumber: 1,
      colorsByPlayerId: Object.assign({}, state.colorsByPlayerId, {
        [playerId]: color,
        [opponentId]: color === "red" ? "white" : "red"
      }),
      acchitoPlayerId: playerId,
      pendingDecision: null,
      history: state.history.concat([{ event: "opening_color_chosen", playerId: playerId, color: color }])
    });
    return { status: "applied", state: next };
  }

  function preparePallinoAcchitoShot(state, input) {
    if (!state || state.schemaVersion !== "boccette-match-v1" || state.phase !== "pallino_acchito") {
      return { status: "invalid_state", reason: "pallino_acchito_not_expected", state: state || null };
    }
    if (!input || !finiteNumber(input.releaseX) || !finiteNumber(input.power) || input.power < 0 || input.power > 1 ||
        !input.direction || !finiteNumber(input.direction.x) || !finiteNumber(input.direction.y)) {
      return { status: "invalid_input", reason: "punto_direzione_e_potenza_acchito_obbligatori", state: state };
    }
    var radiusM = 0.027;
    var tableWidthM = 1.27;
    var releaseMarginM = radiusM + 0.001;
    var directionLength = Math.hypot(input.direction.x, input.direction.y);
    var releaseY = input.releaseY === undefined ? releaseMarginM : input.releaseY;
    if (!finiteNumber(releaseY) || releaseY < releaseMarginM - 1e-9 || releaseY - radiusM > 1.27 - 0.20 + 1e-9 ||
        input.releaseX < releaseMarginM || input.releaseX > tableWidthM - releaseMarginM) {
      return { status: "invalid_input", reason: "punto_di_rilascio_fuori_dal_lato_corto_di_fondo", state: state };
    }
    if (directionLength < 1e-9 || input.direction.y <= 0) {
      return { status: "invalid_input", reason: "direzione_deve_essere_rivolta_dal_fondo_verso_il_tavolo", state: state };
    }
    return {
      status: "ready",
      shot: {
        phase: "pallino_acchito",
        shooterPlayerId: state.acchitoPlayerId,
        shotBallId: input.pallinoId || "pallino",
        body: { kind: "pallino", radiusM: radiusM, massKg: 0.143 },
        releasePositionM: { x: input.releaseX, y: releaseY },
        direction: { x: input.direction.x / directionLength, y: input.direction.y / directionLength },
        power: input.power
      }
    };
  }

  var ACCHITO_FOUL_CODES = [
    "not_beyond_midline",
    "crossed_20cm_segment",
    "holding_ball_same_hand",
    "pin_hit_directly",
    "pallino_pocketed",
    "low_side_rail_contact",
    "pins_not_reset",
    "support_hand_in_play",
    "support_hand_over_second_diamond"
  ];

  function classifyPallinoAcchitoReport(report) {
    if (!report || typeof report.pallinoId !== "string" || !report.pallinoId ||
        !report.table || !finiteNumber(report.table.widthM) || report.table.widthM <= 0 ||
        !finiteNumber(report.table.lengthM) || report.table.lengthM <= 0 ||
        !Array.isArray(report.events) || !Array.isArray(report.finalObjects) || !report.conditions) {
      return { status: "incomplete_report", reason: "dati_fisici_e_condizioni_dell_articolo_2_obbligatori" };
    }
    var requiredConditions = [
      "preReleaseCrossed20cmSegment",
      "holdingBocciaSameHand",
      "pinsReady",
      "supportHandInsideRails",
      "supportHandProjectsOnTable",
      "supportHandPastSecondDiamond"
    ];
    if (requiredConditions.some(function (key) { return typeof report.conditions[key] !== "boolean"; })) {
      return { status: "incomplete_report", reason: "condizioni_dell_articolo_2_non_tutte_classificate" };
    }
    var pallino = report.finalObjects.find(function (object) {
      return object && object.id === report.pallinoId && object.kind === "pallino";
    });
    if (!pallino) return { status: "incomplete_report", reason: "pallino_finale_non_trovato" };

    var midlineY = report.table.lengthM / 2;
    var foulCodes = [];
    function add(code) { if (foulCodes.indexOf(code) < 0) foulCodes.push(code); }
    if (report.conditions.preReleaseCrossed20cmSegment) add("crossed_20cm_segment");
    if (report.conditions.holdingBocciaSameHand) add("holding_ball_same_hand");
    if (!report.conditions.pinsReady) add("pins_not_reset");
    if (report.conditions.supportHandInsideRails || report.conditions.supportHandProjectsOnTable) add("support_hand_in_play");
    if (report.conditions.supportHandPastSecondDiamond) add("support_hand_over_second_diamond");

    report.events.forEach(function (event) {
      if (!event) return;
      if (event.type === "pin_fallen" && event.causedByObjectId === report.pallinoId && event.causeType === "ball") {
        add("pin_hit_directly");
      }
      if (event.objectId !== report.pallinoId) return;
      if (event.type === "pocketed") add("pallino_pocketed");
      if (event.type === "rail_contact" && ["left","right"].includes(event.railId) && event.positionM && finiteNumber(event.positionM.x) && finiteNumber(event.positionM.y)) {
        var radius = finiteNumber(pallino.radiusM) ? pallino.radiusM : 0.027;
        var nearSide = event.positionM.x <= radius + 0.01 || event.positionM.x >= report.table.widthM - radius - 0.01;
        if (nearSide && event.positionM.y < midlineY) add("low_side_rail_contact");
      }
    });
    if (pallino.finalOutcome === "pocketed") add("pallino_pocketed");

    var outEvent = report.events.find(function (event) {
      return event && event.type === "out_of_field" && event.objectId === report.pallinoId;
    });
    var position = pallino.positionM && finiteNumber(pallino.positionM.x) && finiteNumber(pallino.positionM.y)
      ? pallino.positionM
      : outEvent && outEvent.lastPositionM && finiteNumber(outEvent.lastPositionM.x) && finiteNumber(outEvent.lastPositionM.y)
        ? outEvent.lastPositionM
        : null;
    var pallinoOutOfField = Boolean(outEvent || pallino.finalOutcome === "out_of_field");
    if (pallinoOutOfField && !position) {
      return { status: "incomplete_report", reason: "posizione_del_pallino_uscito_non_disponibile" };
    }
    var pallinoRadius = finiteNumber(pallino.radiusM) && pallino.radiusM >= 0 ? pallino.radiusM : 0.027;
    var pallinoBeyondMidline = Boolean(position && position.y - pallinoRadius > midlineY);
    if (position && !pallinoBeyondMidline) add("not_beyond_midline");
    if (outEvent || pallino.finalOutcome === "out_of_field") {
      if (foulCodes.length === 0) {
        var spots = Array.isArray(report.penaltySpots) ? report.penaltySpots : [];
        var order = ["high", "center-high", "center-low", "low"];
        if (spots.length !== order.length || order.some(function (id) {
          var spot = spots.find(function (item) { return item && item.id === id; });
          return !spot || !spot.positionM || !finiteNumber(spot.positionM.x) || !finiteNumber(spot.positionM.y);
        })) {
          return { status: "incomplete_report", reason: "definizione_delle_quattro_penitenze_incompleta_articolo_6_f" };
        }
        var boccette = report.finalObjects.filter(function (object) {
          return object && object.kind === "boccia" && object.inPlay !== false && object.positionM &&
            finiteNumber(object.positionM.x) && finiteNumber(object.positionM.y);
        });
        var freeSpot = null;
        for (var i = 0; i < order.length; i++) {
          var candidate = spots.find(function (spot) { return spot && spot.id === order[i]; });
          var occupied = boccette.some(function (ball) {
            var ballRadius = finiteNumber(ball.radiusM) && ball.radiusM >= 0 ? ball.radiusM : 0.028575;
            var spotRadius = finiteNumber(candidate.occupancyRadiusM) && candidate.occupancyRadiusM >= 0 ? candidate.occupancyRadiusM : 0;
            return distance(ball.positionM, candidate.positionM) <= ballRadius + spotRadius + 1e-9;
          });
          if (!occupied) { freeSpot = candidate; break; }
        }
        if (freeSpot) {
          return {
            status: "classified", valid: true, foulCodes: [], pallinoId: report.pallinoId,
            positionM: { x: freeSpot.positionM.x, y: freeSpot.positionM.y },
            penaltySpotId: freeSpot.id, pallinoOutOfField: true,
            reason: "pallino_uscito_alla_prima_penitenza_libera_articolo_6_f"
          };
        }
        var holes = report.table.pockets;
        var highLeftHole = Array.isArray(holes) ? holes.find(function (hole) { return hole && hole.id === "high-left"; }) : null;
        if (!highLeftHole || !highLeftHole.positionM || !finiteNumber(highLeftHole.positionM.x) || !finiteNumber(highLeftHole.positionM.y)) {
          return { status: "incomplete_report", reason: "geometria_buca_alta_sinistra_mancante_articolo_6_f" };
        }
        return {
          status: "classified",
          valid: true,
          foulCodes: [],
          pallinoId: report.pallinoId,
          positionM: { x: highLeftHole.positionM.x, y: highLeftHole.positionM.y },
          remainsInHole: true,
          holeId: "high-left",
          pallinoOutOfField: true,
          reason: "penitenze_occupate_pallino_restante_buca_alta_sinistra_articolo_6_f"
        };
      }
    } else if (!position && pallino.finalOutcome !== "pocketed") {
      return { status: "incomplete_report", reason: "posizione_finale_del_pallino_non_disponibile" };
    } else if (position && !pallinoBeyondMidline) {
      add("not_beyond_midline");
    }

    return {
      status: "classified",
      valid: foulCodes.length === 0,
      foulCodes: foulCodes,
      pallinoId: report.pallinoId,
      positionM: position ? { x: position.x, y: position.y } : null
    };
  }

  function resolvePallinoAcchitoFromPhysics(state, report) {
    var classification = classifyPallinoAcchitoReport(report);
    if (classification.status !== "classified") return classification;
    if (!classification.valid) {
      var faultPlacement = acchitoFaultPallinoPlacement(report);
      if (faultPlacement.status !== "ready") {
        return { status: "needs_rule_policy", reason: faultPlacement.reason, state: state, classification: classification, objectActions: [], scoreDeltas: [] };
      }
      classification = Object.assign({}, classification, { faultPallinoAction: faultPlacement.action });
    }
    var resolution = resolvePallinoAcchito(state, classification);
    return Object.assign({ classification: classification }, resolution);
  }

  function acchitoFaultPallinoPlacement(report) {
    var spots = report && report.penaltySpots;
    var order = PENALTY_ORDER_HIGH_TO_LOW;
    if (!Array.isArray(spots) || spots.length !== 4 || !Array.isArray(report.finalObjects)) {
      return { status: "needs_rule_policy", reason: "dati_penitenze_o_posizioni_finali_mancanti" };
    }
    var boccette = report.finalObjects.filter(function (object) {
      return object && object.kind === "boccia" && object.inPlay !== false && object.positionM &&
        finiteNumber(object.positionM.x) && finiteNumber(object.positionM.y);
    });
    for (var i = 0; i < order.length; i++) {
      var spot = spots.find(function (item) { return item && item.id === order[i]; });
      if (!spot || !spot.positionM || !finiteNumber(spot.positionM.x) || !finiteNumber(spot.positionM.y)) {
        return { status: "needs_rule_policy", reason: "definizione_penitenze_incompleta" };
      }
      var occupied = boccette.some(function (ball) {
        var ballRadius = finiteNumber(ball.radiusM) && ball.radiusM >= 0 ? ball.radiusM : 0.028575;
        var spotRadius = finiteNumber(spot.occupancyRadiusM) && spot.occupancyRadiusM >= 0 ? spot.occupancyRadiusM : 0;
        return distance(ball.positionM, spot.positionM) <= ballRadius + spotRadius + 1e-9;
      });
      if (!occupied) {
        return { status: "ready", action: {
          type: "place_pallino_on_penalty", objectId: report.pallinoId,
          penaltySpotId: spot.id, positionM: spot.positionM
        } };
      }
    }
    var pockets = report.table && report.table.pockets;
    var highLeft = Array.isArray(pockets) ? pockets.find(function (hole) { return hole && hole.id === "high-left"; }) : null;
    if (!highLeft || !highLeft.positionM || !finiteNumber(highLeft.positionM.x) || !finiteNumber(highLeft.positionM.y)) {
      return { status: "needs_rule_policy", reason: "penitenze_occupate_e_buca_alta_sinistra_non_definita" };
    }
    return { status: "ready", action: {
      type: "remain_in_hole_until_hand_end", objectId: report.pallinoId,
      holeId: "high-left", positionM: highLeft.positionM,
      policyBasis: "estensione_digitale_articolo_2_e_6_f"
    } };
  }

  function resolvePallinoAcchito(state, report) {
    if (!state || state.schemaVersion !== "boccette-match-v1" || state.phase !== "pallino_acchito") {
      return { status: "invalid_state", reason: "pallino_acchito_not_expected", state: state || null };
    }
    if (!report || typeof report.valid !== "boolean" || !Array.isArray(report.foulCodes)) {
      return { status: "invalid_input", reason: "validità_e_cause_fallo_dell_acchito_obbligatorie", state: state };
    }
    if (report.foulCodes.some(function (code) { return ACCHITO_FOUL_CODES.indexOf(code) < 0; })) {
      return { status: "invalid_input", reason: "causale_fallo_acchito_non_riconosciuta", state: state };
    }
    if (report.valid === (report.foulCodes.length > 0)) {
      return { status: "invalid_input", reason: "validità_incoerente_con_le_cause_fallo", state: state };
    }
    if (report.valid && (!report.positionM || !finiteNumber(report.positionM.x) || !finiteNumber(report.positionM.y))) {
      return { status: "invalid_input", reason: "posizione_del_pallino_acchitato_obbligatoria", state: state };
    }
    var historyEntry = {
      event: "pallino_acchito",
      playerId: state.acchitoPlayerId,
      valid: report.valid,
      foulCodes: report.foulCodes.slice(),
      pallinoOutOfField: report.pallinoOutOfField === true,
      positionM: report.positionM && finiteNumber(report.positionM.x) && finiteNumber(report.positionM.y)
        ? { x: report.positionM.x, y: report.positionM.y }
        : null,
      penaltySpotId: report.penaltySpotId || null,
      remainsInHole: report.remainsInHole === true,
      holeId: report.holeId || null
    };
    var next = Object.assign({}, state, { history: state.history.concat([historyEntry]) });
    if (report.valid) {
      next.phase = "initial_bocciata";
      next.shooterPlayerId = state.acchitoPlayerId;
      next.bocciataIsAcchito = true;
      return {
        status: "applied",
        reason: report.pallinoOutOfField ? report.remainsInHole
          ? "acchito_valido_pallino_in_buca_alta_sinistra_articolo_6_f"
          : "acchito_valido_pallino_alla_penitenza_libera_articolo_6_f"
          : "acchito_valido_articolo_2",
        state: next,
        objectActions: report.pallinoOutOfField
          ? [report.remainsInHole
            ? { type: "remain_in_hole_until_hand_end", objectId: report.pallinoId || "Pallino", holeId: report.holeId || "high-left", positionM: report.positionM }
            : { type: "place_pallino_on_penalty", penaltySpotId: report.penaltySpotId || "high", positionM: report.positionM }]
          : []
      };
    }
    if (!report.faultPallinoAction || report.faultPallinoAction.objectId !== (report.pallinoId || "Pallino")) {
      return { status: "needs_rule_policy", reason: "collocazione_pallino_del_fallo_d_acchito_non_classificata", state: state, objectActions: [], scoreDeltas: [] };
    }
    next.phase = "acchito_fault_choice";
    next.pendingDecision = {
      type: "choose_after_acchito_fault",
      playerId: state.acchitoPlayerId,
      options: ["go_to_point", "bocciata"]
    };
    return {
      status: "pending_choice",
      reason: "fallo_acchito_articolo_2",
      state: next,
      pendingDecision: next.pendingDecision,
      objectActions: [report.faultPallinoAction]
    };
  }

  function chooseAfterAcchitoFault(state, playerId, choice) {
    if (!state || state.schemaVersion !== "boccette-match-v1" || !["acchito_fault_choice", "initial_bocciata_fault_choice"].includes(state.phase) || !state.pendingDecision) {
      return { status: "invalid_state", reason: "scelta_dopo_fallo_acchito_non_attesa", state: state || null };
    }
    if (state.pendingDecision.playerId !== playerId) return { status: "invalid_player", reason: "scelta_spetta_a_chi_ha_acchitato", state: state };
    if (choice !== "go_to_point" && choice !== "bocciata") return { status: "invalid_choice", reason: "scelta_non_valida", state: state };
    var next = Object.assign({}, state, {
      phase: choice === "bocciata" ? "initial_bocciata" : "ordinary_play",
      shooterPlayerId: playerId,
      bocciataIsAcchito: choice === "bocciata",
      pendingDecision: null,
      history: state.history.concat([{ event: state.phase === "initial_bocciata_fault_choice" ? "initial_bocciata_fault_choice" : "acchito_fault_choice", playerId: playerId, choice: choice }])
    });
    return {
      status: "applied",
      reason: choice === "bocciata" ? "bocciata_d_acchito_dopo_fallo_articolo_2" : "scelta_andare_a_punto_articolo_2",
      state: next
    };
  }

  function resolveInitialBocciataFromPhysics(state, context, report) {
    if (!state || state.schemaVersion !== "boccette-match-v1" || state.phase !== "initial_bocciata") {
      return { status: "invalid_state", reason: "bocciata_d_acchito_non_attesa", state: state || null };
    }
    if (!context || context.phase !== "initial_bocciata" || typeof context.shotBallId !== "string" ||
        typeof context.shooterPlayerId !== "string" || !Array.isArray(context.objectsBefore) ||
        !report || !Array.isArray(report.events)) {
      return { status: "invalid_input", reason: "contesto_o_eventi_della_bocciata_iniziale_mancanti", state: state };
    }
    var events = report.events.slice().sort(function (a, b) { return a.sequence - b.sequence; });
    var directPin = events.some(function (event) {
      return event.type === "pin_fallen" && event.causedByObjectId === context.shotBallId && event.causeType === "ball";
    });
    var upperRail = events.some(function (event) {
      if (event.type !== "rail_contact" || (event.objectId !== context.shotBallId && event.objectId !== context.pallinoId)) return false;
      var rail = String(event.railId || "").toLowerCase();
      return rail === "alta" || rail === "high" || rail === "top" || rail.indexOf("alta") >= 0 || rail.indexOf("high") >= 0;
    });
    var firstObjectContact = events.find(function (event) {
      return event.type === "collision" && (event.aId === context.shotBallId || event.bId === context.shotBallId);
    });
    var firstBallContact = events.find(function (event) {
      if (event.type !== "collision" || (event.aId !== context.shotBallId && event.bId !== context.shotBallId)) return false;
      var otherId = event.aId === context.shotBallId ? event.bId : event.aId;
      var otherKind = event.aId === context.shotBallId ? event.bKind : event.aKind;
      if (!otherKind) {
        var otherBefore = context.objectsBefore.find(function (object) { return object.id === otherId; });
        otherKind = otherBefore && otherBefore.kind;
      }
      return otherKind !== "birillo" && otherKind !== "pin";
    });
    var launchElevationDeg = Number(context.launchElevationDeg) || 0;
    var firstTableContact = events.find(function (event) {
      return event.type === "table_contact" && event.objectId === context.shotBallId;
    });
    var airborneContactBeforeCloth = launchElevationDeg > 0 && firstBallContact &&
      (!firstTableContact || firstBallContact.timeSeconds <= firstTableContact.timeSeconds);
    var directSameSideHighPocket = isDirectSameSideHighPocket(context, events);
    var openingBallLost = events.some(function (event) {
      return event.objectId === context.shotBallId && (event.type === "pocketed" || event.type === "out_of_field");
    });
    var firstContactWasPallino = Boolean(firstObjectContact &&
      (firstObjectContact.aId === context.pallinoId || firstObjectContact.bId === context.pallinoId));
    var pallinoUpperRail = events.some(function (event) {
      if (event.type !== "rail_contact" || event.objectId !== context.pallinoId) return false;
      var rail = String(event.railId || "").toLowerCase();
      return rail === "alta" || rail === "high" || rail === "top" || rail.indexOf("alta") >= 0 || rail.indexOf("high") >= 0;
    });
    var stateEntry = {
      event: "initial_bocciata_resolved",
      playerId: context.shooterPlayerId,
      firstContactWasPallino: firstContactWasPallino,
      launchElevationDeg: launchElevationDeg,
      tableTouchedBeforeObject: !airborneContactBeforeCloth,
      upperRailTouched: upperRail,
      pallinoFirstAndUpperRail: firstContactWasPallino && pallinoUpperRail,
      directPin: directPin
    };
    if (airborneContactBeforeCloth) {
      var foulState = Object.assign({}, state, {
        phase: "ordinary_play",
        shooterPlayerId: null,
        pendingDecision: null,
        history: state.history.concat([Object.assign({}, stateEntry, { valid: false, foul: "articolo_4_m_no_table_contact_before_object" })])
      });
      return {
        status: "foul",
        reason: "articolo_4_m_boccia_ha_urtato_un_oggetto_prima_del_panno",
        state: foulState,
        objectActions: [
          { type: "annul_shot_ball", objectId: context.shotBallId },
          { type: "restore_to_snapshot", objects: context.objectsBefore }
        ],
        scoreDeltas: [],
        notes: ["Art. 4.M: la boccia tirata deve toccare il panno prima di urtare il pallino o un’altra boccia; boccia tirata annullata e altri oggetti ripristinati."]
      };
    }
    if (directPin || (!upperRail && !directSameSideHighPocket && !openingBallLost)) {
      var penaltyPlacement = initialBocciataPenaltyAction(context, report);
      if (penaltyPlacement.status !== "ready") {
        return { status: "needs_rule_policy", reason: penaltyPlacement.reason, state: state, objectActions: [], scoreDeltas: [] };
      }
      var foulState = Object.assign({}, state, {
        phase: "initial_bocciata_fault_choice",
        pendingDecision: { type: "choose_after_initial_bocciata_fault", playerId: context.shooterPlayerId, options: ["go_to_point", "bocciata"] },
        history: state.history.concat([Object.assign({}, stateEntry, { valid: false, foul: directPin ? "pin_hit_directly" : "upper_rail_not_touched" })])
      });
      return {
        status: "pending_choice",
        reason: directPin ? "articolo_3_f_pin_colpito_direttamente" : "articolo_3_h_obbligo_sponda_alta_non_assolto",
        state: foulState,
        pendingDecision: foulState.pendingDecision,
        objectActions: [
          { type: "annul_shot_ball", objectId: context.shotBallId },
          penaltyPlacement.action
        ],
        scoreDeltas: awardsFor(report, context).map(function (award) {
          return Object.assign({}, award, {
            playerId: context.opponentPlayerId,
            reason: "acchito_punti_all_avversario:" + award.reason
          });
        })
      };
    }
    var shotContext = Object.assign({}, context, {
      initialBocciataValid: firstContactWasPallino && pallinoUpperRail
    });
    var resolutionResult = evaluateShot(shotContext, report);
    if (resolutionResult.status === "applied") {
      var openingLost=openingBallLost;
      var replyRequired=openingLost&&!context.initialBocciataReply;
      resolutionResult.reason = context.initialBocciataReply&&openingLost?"articolo_6i_punto_non_preso":directSameSideHighPocket
        ? "eccezione_buca_alta_lato_tiro_articolo_3_j"
        : shotContext.initialBocciataValid
          ? "initial_bocciata_valida_articolo_3"
          : "punti_della_bocciata_iniziale_trasferiti_articolo_3";
    }
    resolutionResult.notes.push(directSameSideHighPocket
      ? "Art. 3.J: boccia caduta direttamente nella buca alta dal lato di tiro; 2 punti all’avversario e altri punti del tiro annullati."
      : shotContext.initialBocciataValid
        ? "Art. 3: pallino colpito per primo e pallino a contatto con la sponda alta; punti valutati secondo le regole della bocciata d’acchito."
        : "Art. 3: i punti eventualmente realizzati nella bocciata d’acchito vanno all’avversario.");
    if (resolutionResult.status === "applied") {
      resolutionResult.state = Object.assign({}, state, {
        phase: replyRequired?"initial_bocciata":"ordinary_play",
        shooterPlayerId: replyRequired?context.opponentPlayerId:null,
        bocciataIsAcchito:replyRequired,
        initialBocciataReply:replyRequired,
        pendingDecision: null,
        history: state.history.concat([Object.assign({}, stateEntry, { valid: true, scoringValid: shotContext.initialBocciataValid })])
      });
    } else resolutionResult.state = state;
    return resolutionResult;
  }

  return {
    resolveDigitalResidual: resolveDigitalResidual,
    resolveStationaryDisplacement: resolveStationaryDisplacement,
    resolveArticle8: resolveArticle8,
    resolveArticle9: resolveArticle9,
    resolveArticle10: resolveArticle10,
    resolveOfficiatingReview: resolveOfficiatingReview,
    decideDigitalMatchTie: decideDigitalMatchTie,
    evaluateShot: evaluateShot,
    resolveEarlyStop: resolveEarlyStop,
    evaluateHandColorPoints: evaluateHandColorPoints,
    decideAccostoTurn: decideAccostoTurn,
    isArticle5CFirstShot: isArticle5CFirstShot,
    evaluateArticle5Pins: evaluateArticle5Pins,
    decidePinPlacement: decidePinPlacement,
    canRequestPinCheck: canRequestPinCheck,
    decidePinFall: decidePinFall,
    createMatchState: createMatchState,
    resolveOpeningAccosto: resolveOpeningAccosto,
    resolveLowerRailAccosto: resolveLowerRailAccosto,
    chooseOpeningColor: chooseOpeningColor,
    preparePallinoAcchitoShot: preparePallinoAcchitoShot,
    classifyPallinoAcchitoReport: classifyPallinoAcchitoReport,
    resolvePallinoAcchitoFromPhysics: resolvePallinoAcchitoFromPhysics,
    resolvePallinoAcchito: resolvePallinoAcchito,
    chooseAfterAcchitoFault: chooseAfterAcchitoFault,
    resolveInitialBocciataFromPhysics: resolveInitialBocciataFromPhysics
  };
});
