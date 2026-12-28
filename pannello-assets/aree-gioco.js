// Aree indipendenti. I controlli originali rimangono nel DOM con gli stessi ID.
(() => {
  const wrap = (element, id, label) => {
    if (!element || document.getElementById(id)) return null;
    const region = document.createElement('div');
    region.id = id;
    region.className = 'area-gioco';
    region.setAttribute('role', 'group');
    region.setAttribute('aria-label', label);
    element.before(region);
    region.append(element);
    return region;
  };
  const board = document.querySelector('.boardWrap');
  const stage = wrap(board, 'tableRegion', 'Area del tavolo');
  if (stage) {
    const scenery = document.createElement('div');
    scenery.id = 'sceneryLayer';
    scenery.className = 'table-layer';
    scenery.setAttribute('aria-hidden', 'true');
    stage.prepend(scenery);
    const overlay = document.createElement('div');
    overlay.id = 'tableOverlay';
    overlay.className = 'table-layer';
    stage.append(overlay);
  }
  wrap(document.querySelector('.matchScore'), 'scoreRegion', 'Area del segnapunti');
})();
