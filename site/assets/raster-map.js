async function mountRasterArchive(root, container, props, loadScript, announce) {
  const notice = 'Showing the pre-processed maps in 2D. On-the-fly comparisons require WebGL. Try enabling graphics acceleration in your browser and reloading.';
  root.querySelector('#live-tab').disabled = true;
  root.querySelector('.tracker-settings-toggle').hidden = true;
  announce(notice);

  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = './assets/leaflet.css';
  try {
    await Promise.all([
      new Promise((resolve, reject) => {
        css.onload = resolve;
        css.onerror = reject;
        document.head.append(css);
      }),
      loadScript(props.vendor_scripts.leaflet),
    ]);
  } catch {
    throw new Error('The 2D map could not load. Check your connection and reload the page.');
  }

  const [west, south, east, north] = props.coverage.bounds;
  const bounds = [[south, west], [north, east]];
  const map = L.map(container, {minZoom: 1, maxZoom: 18, zoomControl: false}).fitBounds(bounds);
  L.control.zoom({position: 'bottomright'}).addTo(map);
  const tileUrl = 'https://basemaps.cartocdn.com/rastertiles/light_all/{z}/{x}/{y}.png';
  const query = props.carto_basemap_key ? '?key=' + encodeURIComponent(props.carto_basemap_key) : '';
  L.tileLayer(tileUrl + query, {
    attribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a> · <a href="https://carto.com/attributions">© CARTO</a>',
    noWrap: true,
  }).addTo(map);

  let layer;
  const buttons = root.querySelectorAll('#archive-controls [data-archive]');
  function select(id) {
    if (layer) map.removeLayer(layer);
    const spec = props.preprocessed_maps[id];
    const source = new pmtiles.PMTiles(spec.url);
    const tiles = L.gridLayer({bounds, noWrap: true, maxNativeZoom: spec.maxzoom});
    tiles.createTile = function(coords, done) {
      const tile = document.createElement('div');
      const controller = new AbortController();
      tile.cancel = () => controller.abort();
      source.getZxy(coords.z, coords.x, coords.y, controller.signal).then(result => {
        if (controller.signal.aborted) return;
        if (!result) { done(null, tile); return; }
        const image = new Image();
        image.alt = '';
        image.onload = () => {
          if (controller.signal.aborted) return;
          tile.append(image);
          done(null, tile);
        };
        image.onerror = () => {
          if (!controller.signal.aborted) done(new Error('Invalid raster tile'), tile);
        };
        tile.imageUrl = URL.createObjectURL(new Blob([result.data]));
        image.src = tile.imageUrl;
      }).catch(error => {
        if (!controller.signal.aborted) done(error, tile);
      });
      return tile;
    };
    tiles.on('tileunload', ({tile}) => {
      tile.cancel();
      if (tile.imageUrl) URL.revokeObjectURL(tile.imageUrl);
    });
    tiles.on('tileerror', () => announce('Some building tiles could not load. Check your connection and reload the page.', true));
    announce(notice);
    layer = tiles.addTo(map);
    buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.archive === id)));
  }
  buttons.forEach(button => button.addEventListener('click', () => select(button.dataset.archive)));
  select(props.default_archive);
}
