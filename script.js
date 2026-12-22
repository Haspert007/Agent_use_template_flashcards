import * as maplibregl from "https://unpkg.com/maplibre-gl@6.19.0/dist/maplibre-gl.mjs";

const travelStorageKey = "travelPlaces";

// Finds a city name on the map and saves it in the browser.
async function addCity(event) {
  event.preventDefault();

  const cityInput = document.getElementById("city");
  const kindInput = document.getElementById("city-kind");
  const monthInput = document.getElementById("visit-month");
  const yearInput = document.getElementById("visit-year");
  const status = document.getElementById("city-status");
  const cityName = cityInput.value.trim();

  if (cityName === "") {
    status.textContent = "Bitte gib eine Stadt ein.";
    return;
  }

  status.textContent = "Stadt wird gesucht...";

  try {
    const searchUrl = "https://nominatim.openstreetmap.org/search?format=json&limit=1&q=" +
      encodeURIComponent(cityName);
    const response = await fetch(searchUrl);
    const results = await response.json();

    if (results.length === 0) {
      status.textContent = "Diese Stadt wurde nicht gefunden.";
      return;
    }

    const place = {
      city: results[0].display_name,
      kind: kindInput.value,
      month: monthInput.value,
      year: yearInput.value,
      longitude: Number(results[0].lon),
      latitude: Number(results[0].lat)
    };
    const savedPlaces = getSavedPlaces();
    savedPlaces.push(place);
    localStorage.setItem(travelStorageKey, JSON.stringify(savedPlaces));

    status.textContent = cityName + " wurde gespeichert.";
    cityInput.value = "";
  } catch (error) {
    console.error("City search error:", error);
    status.textContent = "Die Stadt konnte nicht gesucht werden.";
  }
}

// Reads all saved places from browser storage.
function getSavedPlaces() {
  const savedText = localStorage.getItem(travelStorageKey);

  if (savedText === null) {
    return [];
  }

  return JSON.parse(savedText);
}

// Draws saved pins and lines on the world map.
function drawSavedPlaces() {
  const savedPlaces = getSavedPlaces();
  const allCoordinates = [];

  for (let index = 0; index < savedPlaces.length; index += 1) {
    const place = savedPlaces[index];
    const coordinates = [place.longitude, place.latitude];
    allCoordinates.push(coordinates);

    const marker = new maplibregl.Marker({
      color: place.kind === "home" ? "#7a3e63" : "#e52b78"
    }).setLngLat(coordinates);

    const dateText = getPlaceDate(place);
    const popupText = "<strong>" + place.city + "</strong>" + dateText;
    marker.setPopup(new maplibregl.Popup().setHTML(popupText));
    marker.addTo(map);
  }

  addTravelLines(savedPlaces);

  if (allCoordinates.length === 1) {
    map.flyTo({ center: allCoordinates[0], zoom: 5 });
  }

  if (allCoordinates.length > 1) {
    const bounds = new maplibregl.LngLatBounds();

    for (let index = 0; index < allCoordinates.length; index += 1) {
      bounds.extend(allCoordinates[index]);
    }

    map.fitBounds(bounds, { padding: 80, maxZoom: 5 });
  }
}

// Builds the date shown next to a pin.
function getPlaceDate(place) {
  if (place.month === "" || place.year === "") {
    return "";
  }

  return "<br>" + place.month + "/" + place.year;
}

// Finds a matching home and draws a line from it to each trip.
function addTravelLines(savedPlaces) {
  const tripPlaces = [];

  for (let index = 0; index < savedPlaces.length; index += 1) {
    const place = savedPlaces[index];

    if (place.kind === "trip") {
      const homePlace = findHomeForTrip(place, savedPlaces);

      if (homePlace !== null) {
        tripPlaces.push({
          type: "Feature",
          properties: {},
          geometry: {
            type: "LineString",
            coordinates: [
              [homePlace.longitude, homePlace.latitude],
              [place.longitude, place.latitude]
            ]
          }
        });
      }
    }
  }

  map.addSource("travel-lines", {
    type: "geojson",
    data: {
      type: "FeatureCollection",
      features: tripPlaces
    }
  });

  map.addLayer({
    id: "travel-lines",
    type: "line",
    source: "travel-lines",
    paint: {
      "line-color": "#e52b78",
      "line-width": 3
    }
  });
}

// Returns the most recent saved home that existed before the trip.
function findHomeForTrip(trip, savedPlaces) {
  let matchingHome = null;
  let matchingValue = -1;
  const tripValue = getDateValue(trip);

  for (let index = 0; index < savedPlaces.length; index += 1) {
    const place = savedPlaces[index];
    const placeValue = getDateValue(place);

    if (place.kind === "home" && placeValue <= tripValue && placeValue > matchingValue) {
      matchingHome = place;
      matchingValue = placeValue;
    }
  }

  if (matchingHome === null) {
    for (let index = 0; index < savedPlaces.length; index += 1) {
      if (savedPlaces[index].kind === "home") {
        matchingHome = savedPlaces[index];
        break;
      }
    }
  }

  return matchingHome;
}

// Converts month and year into a number for date comparison.
function getDateValue(place) {
  const year = Number(place.year);
  const month = Number(place.month);

  if (place.year === "" || place.month === "") {
    return 0;
  }

  return (year * 12) + month;
}

const mapElement = document.getElementById("map");
let map = null;
let mapIsReady = false;
const mapStatus = document.getElementById("map-status");

if (mapElement !== null) {
  map = new maplibregl.Map({
    container: "map",
    style: "https://tiles.openfreemap.org/styles/liberty",
    center: [0, 20],
    zoom: 1.5
  });

  map.addControl(new maplibregl.NavigationControl(), "top-right");
  map.on("load", colorMap);
  map.on("error", showMapError);
}

const cityForm = document.getElementById("city-form");

if (cityForm !== null) {
  cityForm.addEventListener("submit", addCity);
}

// Recolors the map layers after the base map has loaded.
function colorMap() {
  const landColor = "#e6a3c7";
  const waterColor = "#182b3a";
  const layers = map.getStyle().layers;

  map.setPaintProperty("background", "background-color", landColor);
  map.setPaintProperty("natural_earth", "raster-opacity", 0);

  for (let index = 0; index < layers.length; index += 1) {
    const layer = layers[index];

    if (layer.type === "fill" && layer.id !== "water") {
      map.setPaintProperty(layer.id, "fill-color", landColor);
      map.setPaintProperty(layer.id, "fill-outline-color", landColor);
      map.setPaintProperty(layer.id, "fill-pattern", null);
    }

    if (layer.id === "water") {
      map.setPaintProperty(layer.id, "fill-color", waterColor);
    }
  }

  setMapLabelsToEnglish();

  mapIsReady = true;
  mapStatus.hidden = true;
  drawSavedPlaces();
}

// Changes the map labels to show English place names instead of local names.
function setMapLabelsToEnglish() {
  const englishLabel = ["coalesce", ["get", "name_en"], ["get", "name"]];
  const layers = map.getStyle().layers;

  for (let index = 0; index < layers.length; index += 1) {
    const layer = layers[index];

    if (layer.layout && layer.layout["text-field"]) {
      map.setLayoutProperty(layer.id, "text-field", englishLabel);
    }
  }
}

// Reports map loading errors and shows a message if the map did not load.
function showMapError(event) {
  console.error("MapLibre error:", event.error);

  if (!mapIsReady) {
    mapStatus.textContent = "Die Karte konnte nicht geladen werden. Prüfe deine Internetverbindung.";
  }
}