(() => {
  "use strict";

  const { images, projects } = window.portfolioCatalog;
  const imageById = new Map(images.map(image => [image.id, image]));
  const groupLayouts = [];
  const categoryByImage = new Map();
  const categorySections = new Map();
  const tilesByButton = new WeakMap();
  const oldSectionLinks = new Map([
    ["fashion", "posters"], ["drinkware", "posters"], ["audio-scenes", "showcase"],
    ["images", "main"], ["headphones", "main"], ["projects", "main"],
    ["audio", "main"], ["selected", "main"], ["collection", "main"],
  ]);
  const header = document.querySelector(".site-header");
  let expandedTile = null;
  let imageCount = 0;
  let resizeFrame = 0;
  let layoutKey = "";

  function element(tag, className) {
    const node = document.createElement(tag);
    node.className = className;
    return node;
  }

  function imageUrl(id, size) {
    return "./assets/" + size + "/" + id + ".webp";
  }

  function createTile(layout, image, label) {
    const button = element("button", "wall-tile");
    const photo = element("img", "wall-photo");
    const ratio = image.width / image.height;
    const tile = { button, photo, image, ratio, layout };
    button.type = "button";
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-pressed", "false");
    button.style.setProperty("--tile-ratio", ratio);
    photo.alt = "";
    photo.width = image.fullWidth;
    photo.height = image.fullHeight;
    photo.decoding = "async";
    photo.loading = imageCount++ < 10 ? "eager" : "lazy";
    photo.draggable = false;
    photo.src = imageUrl(image.id, "thumb");
    button.append(photo);
    tilesByButton.set(button, tile);
    return tile;
  }

  function createGroup(section, group, start) {
    const block = element("div", "wall-group");
    const heading = element("div", "wall-group-header");
    const title = element("h3", "wall-group-title");
    const swatch = element("span", "wall-swatch");
    const hex = element("span", "wall-group-hex");
    swatch.setAttribute("aria-hidden", "true");
    swatch.style.setProperty("--swatch", group.swatch);
    title.append(swatch, group.color);
    hex.textContent = group.swatch.toUpperCase();
    heading.append(title, hex);
    const rows = element("div", "wall-group-rows");
    const layout = { rows, tiles: [] };
    block.append(heading, rows);
    layout.tiles = group.ids.map((id, index) => {
      categoryByImage.set(id, section.key);
      return createTile(layout, imageById.get(id), section.title + " " + group.color + " 第 " + (start + index + 1) + " 张");
    });
    groupLayouts.push(layout);
    return block;
  }

  for (const section of window.portfolioGalleryOrder) {
    const region = document.querySelector('[data-gallery-category="' + section.key + '"]');
    const grid = region.querySelector("[data-gallery-grid]");
    const counter = region.querySelector("[data-gallery-count]");
    let sectionCount = 0;
    const blocks = section.groups.filter(group => group.ids.length).map(group => {
      const block = createGroup(section, group, sectionCount);
      sectionCount += group.ids.length;
      return block;
    });
    grid.append(...blocks);
    if (counter) counter.textContent = sectionCount + " 张";
    categorySections.set(section.key, region);
  }

  function appendRows(output, tiles, { width, gap, target, limit }) {
    let batch = [];
    let ratioSum = 0;

    function flush(trailing) {
      if (!batch.length) return;
      const row = element("div", "wall-row");
      const space = width - (batch.length - 1) * gap;
      const available = (batch.length === 1 ? space * .84 : space) / ratioSum;
      const height = Math.min(available, target * (trailing ? 1 : 1.23));
      if (height * ratioSum + (batch.length - 1) * gap < width - 1) row.dataset.last = "";
      row.style.setProperty("--wall-row-height", height + "px");
      row.append(...batch.map(tile => tile.button));
      output.append(row);
      batch = [];
      ratioSum = 0;
    }

    for (const tile of tiles) {
      const before = ratioSum * target + Math.max(0, batch.length - 1) * gap;
      const after = (ratioSum + tile.ratio) * target + batch.length * gap;
      // Compare the sizes on either side of the proposed line break.
      if (batch.length && after > width && before > width * .81 && after - width > width - before) flush(false);
      batch.push(tile);
      ratioSum += tile.ratio;
      const occupied = ratioSum * target + (batch.length - 1) * gap;
      if (occupied >= width || (batch.length >= limit && occupied > width * .84)) flush(false);
    }
    flush(true);
  }

  function layoutGroup(layout, settings) {
    const output = document.createDocumentFragment();
    const selected = layout.tiles.indexOf(expandedTile);
    if (selected === -1) {
      appendRows(output, layout.tiles, settings);
    } else {
      appendRows(output, layout.tiles.slice(0, selected), settings);
      const row = element("div", "wall-row is-expanded");
      row.style.setProperty("--wall-expand-center", expandedTile.center + "%");
      row.append(expandedTile.button);
      output.append(row);
      appendRows(output, layout.tiles.slice(selected + 1), settings);
    }
    layout.rows.replaceChildren(output);
  }

  function readSettings(rows) {
    const styles = getComputedStyle(rows);
    return {
      width: rows.clientWidth,
      gap: parseFloat(styles.getPropertyValue("--wall-gap")) || 8,
      target: parseFloat(styles.getPropertyValue("--wall-row-target")) || 154,
      limit: parseFloat(styles.getPropertyValue("--wall-row-limit")) || 6,
    };
  }

  function restoreFocus(focused) {
    if (focused && tilesByButton.has(focused) && document.activeElement !== focused) {
      focused.focus({ preventScroll: true });
    }
  }

  function layoutAll() {
    resizeFrame = 0;
    const settings = readSettings(groupLayouts[0].rows);
    const key = Object.values(settings).join("/");
    if (!settings.width || key === layoutKey) return;
    layoutKey = key;
    const focused = document.activeElement;
    for (const layout of groupLayouts) layoutGroup(layout, settings);
    restoreFocus(focused);
  }

  function scheduleLayout() {
    if (!resizeFrame) resizeFrame = window.requestAnimationFrame(layoutAll);
  }

  function setTileState(tile, expanded) {
    tile.button.classList.toggle("is-expanded", expanded);
    tile.button.setAttribute("aria-pressed", String(expanded));
    if (expanded) tile.photo.loading = "eager";
    tile.photo.src = imageUrl(tile.image.id, expanded ? "full" : "thumb");
  }

  function toggleTile(tile) {
    const { button } = tile;
    const position = button.getBoundingClientRect();
    const focused = document.activeElement;
    const previous = expandedTile;
    expandedTile = previous === tile ? null : tile;
    if (previous) setTileState(previous, false);
    if (expandedTile) {
      const region = tile.layout.rows.getBoundingClientRect();
      expandedTile.center = (position.left + position.width / 2 - region.left) / region.width * 100;
      setTileState(expandedTile, true);
    }
    if (previous && previous.layout !== tile.layout) layoutGroup(previous.layout, readSettings(previous.layout.rows));
    layoutGroup(tile.layout, readSettings(tile.layout.rows));
    restoreFocus(focused);

    const headerBottom = getComputedStyle(header).position === "sticky" ? header.getBoundingClientRect().bottom : 0;
    const preferredTop = Math.max(headerBottom + 10, Math.min(position.top, innerHeight * (expandedTile ? .35 : .75)));
    const difference = button.getBoundingClientRect().top - preferredTop;
    if (Math.abs(difference) > 1) window.scrollBy({ top: difference, behavior: "instant" });
  }

  function projectCategory(project) {
    if (project.slug === "hero-visuals") return "showcase";
    const counts = new Map();
    for (const id of project.ids) {
      const category = categoryByImage.get(id);
      if (category) counts.set(category, (counts.get(category) || 0) + 1);
    }
    return [...counts].sort((first, second) => second[1] - first[1])[0]?.[0];
  }

  const oldProjectLinks = new Map(projects.map(project => [project.slug, projectCategory(project)]));

  function openSectionFromHash() {
    const hash = location.hash.slice(1).replace(/^chapter-/, "");
    const project = hash.startsWith("project/") ? hash.slice(8) : undefined;
    const alias = oldSectionLinks.get(hash) || oldProjectLinks.get(project);
    const category = alias || hash;
    const section = categorySections.get(category);
    if (!section) return;
    if (alias) history.replaceState(history.state, "", "#" + alias);
    section.scrollIntoView({ block: "start", behavior: "instant" });
  }

  const wall = document.querySelector("[data-gallery-category]").parentElement;
  wall.addEventListener("click", event => {
    const tile = tilesByButton.get(event.target.closest(".wall-tile"));
    if (tile) toggleTile(tile);
  });

  layoutAll();
  openSectionFromHash();
  window.addEventListener("hashchange", openSectionFromHash);
  window.addEventListener("resize", scheduleLayout, { passive: true });
  if ("ResizeObserver" in window) new ResizeObserver(scheduleLayout).observe(groupLayouts[0].rows);
})();
