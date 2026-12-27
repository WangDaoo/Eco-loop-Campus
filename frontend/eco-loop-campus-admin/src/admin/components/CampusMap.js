import { ArrowsOutCardinal, CaretDown, CaretLeft, CaretRight, CaretUp, CheckCircle, Crosshair, Minus, Plus, SlidersHorizontal, Trash, XCircle } from "@phosphor-icons/react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import proj4 from "proj4";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isOpenFeedback } from "../data/feedbackConfig";
import { BIN_GROUPS, STATUS_LABELS, getGroupColor, resolveBinGroup } from "../data/wasteConfig";
import StatusBadge from "./StatusBadge";

const CAMPUS_FRAME = {
  minX: 609973.5284937217,
  minY: 2315979.1727699493,
  maxX: 610853.1673639194,
  maxY: 2316582.0362756485,
};

const STATION_FOCUS_ZOOM = 19;
const FIT_OPTIONS = { padding: [22, 22], maxZoom: 18, animate: true };
const POSITION_NUDGE_STEP = 1;
const MAP_ATTRIBUTION = "© OpenStreetMap, Overture Maps, OpenGeoHub";

proj4.defs("EPSG:32648", "+proj=utm +zone=48 +datum=WGS84 +units=m +no_defs");

const geoJsonLayers = [
  { id: "buildings", label: "Tòa nhà", countLabel: "233 tòa nhà", fileName: "buildings", url: "/assets/geojson/buildings.geojson", color: "#a3b3a8", fillColor: "#d3ddd5", weight: 1, fillOpacity: 1 },
  { id: "roads", label: "Đường sá", countLabel: "64 tuyến đường", fileName: "roads", url: "/assets/geojson/roads.geojson", color: "#ffffff", weight: 4.5, opacity: 1 },
  { id: "contours", label: "Địa hình", countLabel: "15 đường đồng mức", fileName: "contours", url: "/assets/geojson/contours.geojson", color: "#b4c3b9", weight: 1, dashArray: "4, 4" },
  { id: "frame", label: "Ranh giới", countLabel: "1 khung campus", fileName: "frame", url: "/assets/geojson/frame.geojson", color: "#1c4636", weight: 2, fillOpacity: 0 },
  { id: "green", label: "Mảng xanh", countLabel: "0 mảng xanh", fileName: "green", url: "/assets/geojson/green_areas.geojson", color: "#8fc7a2", fillColor: "#c9e6d1", weight: 1, fillOpacity: 0.45 },
  { id: "trees", label: "Cây xanh", countLabel: "0 cây", fileName: "trees", url: "/assets/geojson/trees.geojson", color: "#6fae8c", fillColor: "#c9e6d1", weight: 1, fillOpacity: 0.55 },
  { id: "railways", label: "Đường sắt", countLabel: "0 tuyến", fileName: "railways", url: "/assets/geojson/railways.geojson", color: "#a855f7", weight: 2, dashArray: "8, 5" },
];

function utmToLatLng(coords) {
  const converted = proj4("EPSG:32648", "EPSG:4326", [coords[0], coords[1]]);
  return L.latLng(converted[1], converted[0]);
}

/** Khung bao cả trường; mọi điểm thùng đều nằm trong khung này. */
function getCampusBounds() {
  return L.latLngBounds(
    [CAMPUS_FRAME.minX, CAMPUS_FRAME.maxX].flatMap(x => [CAMPUS_FRAME.minY, CAMPUS_FRAME.maxY].map(y => utmToLatLng([x, y])))
  );
}

function stationToLatLng(station) {
  const x = CAMPUS_FRAME.minX + ((CAMPUS_FRAME.maxX - CAMPUS_FRAME.minX) * station.x) / 100;
  const y = CAMPUS_FRAME.maxY - ((CAMPUS_FRAME.maxY - CAMPUS_FRAME.minY) * station.y) / 100;
  return utmToLatLng([x, y]);
}

function clampPercent(value) {
  return Math.max(0, Math.min(100, Number(value)));
}

function roundedPercent(value) {
  return Math.round(clampPercent(value) * 10) / 10;
}

function readPercent(value, fallback) {
  if (value === null || value === undefined || value === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? roundedPercent(parsed) : fallback;
}

function latLngToStationPosition(latLng) {
  const converted = proj4("EPSG:4326", "EPSG:32648", [latLng.lng, latLng.lat]);
  const x = ((converted[0] - CAMPUS_FRAME.minX) / (CAMPUS_FRAME.maxX - CAMPUS_FRAME.minX)) * 100;
  const y = ((CAMPUS_FRAME.maxY - converted[1]) / (CAMPUS_FRAME.maxY - CAMPUS_FRAME.minY)) * 100;
  return { x: roundedPercent(x), y: roundedPercent(y) };
}

function positionsDiffer(a, b) {
  if (!a || !b) return false;
  return roundedPercent(a.x) !== roundedPercent(b.x) || roundedPercent(a.y) !== roundedPercent(b.y);
}

const fixedPositions = {
  A1: { x: 30, y: 78, label: "Nhà A1", zone: "Khu mô phỏng - cổng chính" },
  Canteen: { x: 54, y: 72, label: "Căn tin", zone: "Khu mô phỏng - dịch vụ" },
  Library: { x: 39, y: 86, label: "Thư viện", zone: "Khu mô phỏng - học tập" },
};

const fallbackPositions = [
  { x: 43, y: 73, label: "Sân trung tâm", zone: "Khu mô phỏng - trung tâm" },
  { x: 50, y: 82, label: "Nhà học", zone: "Khu mô phỏng - lớp học" },
  { x: 65, y: 64, label: "Khu thể thao", zone: "Khu mô phỏng - hoạt động" },
  { x: 33, y: 92, label: "Văn phòng", zone: "Khu mô phỏng - hành chính" },
];

const gisLegend = [
  { id: "buildings", label: "Tòa nhà", className: "is-building" },
  { id: "roads", label: "Đường sá", className: "is-road" },
  { id: "green", label: "Mảng xanh", className: "is-green" },
  { id: "contours", label: "Địa hình", className: "is-contour" },
  { id: "frame", label: "Ranh giới campus", className: "is-frame" },
];

function getStationPosition(bin, index) {
  const base = fixedPositions[bin.building] || fallbackPositions[index % fallbackPositions.length];
  return {
    ...base,
    x: readPercent(bin.mapX ?? bin.map_x, base.x),
    y: readPercent(bin.mapY ?? bin.map_y, base.y),
  };
}

function capacityTone(capacity) {
  if (capacity >= 80) return "cao";
  if (capacity >= 55) return "trung bình";
  return "ổn định";
}

function stationStatusCode(status) {
  const normalized = typeof status === "string" ? status.trim().toLowerCase() : "";
  return Object.prototype.hasOwnProperty.call(STATUS_LABELS, normalized) ? normalized : "";
}

function countOpenFeedbackByBin(feedback) {
  return feedback.filter(isOpenFeedback).reduce((acc, item) => {
    if (!item.binId) return acc;
    acc[item.binId] = (acc[item.binId] || 0) + 1;
    return acc;
  }, {});
}

function appendTooltipLine(container, tagName, text) {
  const element = document.createElement(tagName);
  element.textContent = text;
  container.appendChild(element);
}

function createStationTooltip(station, statusText) {
  const tooltip = document.createElement("div");
  tooltip.className = "eg-station-tooltip-content";
  appendTooltipLine(tooltip, "strong", station.name);
  appendTooltipLine(tooltip, "span", station.zone);
  appendTooltipLine(tooltip, "span", station.location);
  appendTooltipLine(tooltip, "span", `${station.binGroup} - ${statusText}`);
  appendTooltipLine(tooltip, "span", `Sức chứa ${station.capacity}% - ${capacityTone(station.capacity)}`);
  if (station.openFeedbackCount) appendTooltipLine(tooltip, "span", `${station.openFeedbackCount} phản hồi mở`);
  appendTooltipLine(tooltip, "span", `QR: ${station.qrCode}`);
  return tooltip;
}

function addStationMarkers(layerGroup, stations, options = {}) {
  const { editingStationId, onDraftPosition, onSelect, selectedStationId } = options;
  stations.forEach(station => {
    const statusText = STATUS_LABELS[station.status] || station.status;
    const marker = L.marker(stationToLatLng(station), {
      alt: `Điểm thùng ${station.name}, ${station.location}, ${station.binGroup}, ${statusText}${station.openFeedbackCount ? `, ${station.openFeedbackCount} phản hồi mở` : ""}`,
      draggable: editingStationId === station.id,
      keyboard: true,
      title: `${station.name} - ${station.binGroup} - ${statusText}${station.openFeedbackCount ? ` - ${station.openFeedbackCount} phản hồi mở` : ""}`,
      icon: L.divIcon({
        className: "eg-leaflet-station-marker",
        html: `<span class="eg-leaflet-station-pin${station.openFeedbackCount ? " has-feedback" : ""}${selectedStationId === station.id ? " is-selected" : ""}${editingStationId === station.id ? " is-editing" : ""}" style="--group-color: ${getGroupColor(station.binGroup)}"></span>`,
        iconSize: [38, 38],
        iconAnchor: [19, 19],
      }),
    }).bindTooltip(createStationTooltip(station, statusText), {
      className: "eg-leaflet-station-tooltip",
      direction: "top",
      offset: [0, -18],
      opacity: 1,
      sticky: true,
    });

    marker.on("click", () => {
      if (editingStationId !== station.id) onSelect?.(station);
    });
    marker.on("dragstart", () => {
      if (editingStationId !== station.id) onSelect?.(station);
    });
    marker.on("dragend", event => onDraftPosition?.(station.id, latLngToStationPosition(event.target.getLatLng())));
    marker.addTo(layerGroup);
  });
}

export default function CampusMap({ bins = [], feedback = [], onUpdateBinPosition }) {
  const [enabledLayers, setEnabledLayers] = useState(() => new Set(["buildings", "roads", "contours", "frame"]));
  const [layerPanelOpen, setLayerPanelOpen] = useState(false);
  const [selectedStationId, setSelectedStationId] = useState(null);
  const [editingPosition, setEditingPosition] = useState(false);
  const [draftPosition, setDraftPosition] = useState(null);
  const [savingPosition, setSavingPosition] = useState(false);
  const [positionError, setPositionError] = useState("");
  const mapElementRef = useRef(null);
  const leafletMapRef = useRef(null);
  const leafletLayerGroupRef = useRef(null);
  const latestBoundsRef = useRef(null);
  const hasFitInitialBoundsRef = useRef(false);
  const geoJsonCacheRef = useRef(new Map());
  const openFeedbackByBin = useMemo(() => countOpenFeedbackByBin(feedback), [feedback]);
  const stations = useMemo(() => bins.map((bin, index) => ({
    ...bin,
    binGroup: resolveBinGroup(bin.binGroup) || bin.binGroup,
    status: stationStatusCode(bin.status) || bin.status || "active",
    capacity: readPercent(bin.capacity, 0),
    ...getStationPosition(bin, index),
    openFeedbackCount: openFeedbackByBin[bin.id] || 0,
  })), [bins, openFeedbackByBin]);
  const effectiveSelectedStationId = selectedStationId || stations.find(station => station.openFeedbackCount > 0)?.id || stations[0]?.id || null;
  const selectedStation = useMemo(() => stations.find(station => station.id === effectiveSelectedStationId) || null, [effectiveSelectedStationId, stations]);
  const visibleStations = useMemo(() => stations.map(station => (
    station.id === effectiveSelectedStationId && draftPosition ? { ...station, ...draftPosition } : station
  )), [draftPosition, effectiveSelectedStationId, stations]);
  const selectedFeedback = useMemo(() => feedback.filter(item => item.binId === selectedStation?.id), [feedback, selectedStation]);
  const openSelectedFeedbackCount = selectedFeedback.filter(isOpenFeedback).length;
  const hasPositionChanges = positionsDiffer(selectedStation, draftPosition);
  const activeCount = stations.filter(station => station.status === "active").length;
  const maintenanceCount = stations.filter(station => station.status === "maintenance").length;
  const openFeedbackCount = stations.reduce((sum, station) => sum + station.openFeedbackCount, 0);

  const focusStationOnMap = useCallback((station) => {
    const map = leafletMapRef.current;
    if (!map || !station) return;
    map.flyTo(stationToLatLng(station), Math.max(map.getZoom(), STATION_FOCUS_ZOOM), { animate: true, duration: 0.45 });
  }, []);

  const selectStation = useCallback((station, focusMap = false) => {
    setSelectedStationId(station.id);
    setDraftPosition({ x: station.x, y: station.y });
    setEditingPosition(false);
    setPositionError("");
    if (focusMap) focusStationOnMap(station);
  }, [focusStationOnMap]);

  useEffect(() => {
    if (!stations.length) {
      setSelectedStationId(null);
      setDraftPosition(null);
      return;
    }
    if (!selectedStationId || !stations.some(station => station.id === selectedStationId)) {
      const firstStationWithFeedback = stations.find(station => station.openFeedbackCount > 0);
      const nextStation = firstStationWithFeedback || stations[0];
      setSelectedStationId(nextStation.id);
      setDraftPosition({ x: nextStation.x, y: nextStation.y });
      setEditingPosition(false);
      setPositionError("");
    }
  }, [selectedStationId, stations]);

  useEffect(() => {
    if (!selectedStation || editingPosition) return;
    setDraftPosition({ x: selectedStation.x, y: selectedStation.y });
  }, [editingPosition, selectedStation]);

  useEffect(() => {
    if (!mapElementRef.current || leafletMapRef.current) return undefined;

    const map = L.map(mapElementRef.current, {
      center: [20.942, 106.059],
      zoom: 16,
      minZoom: 15,
      maxZoom: 22,
      zoomSnap: 0.25,
      zoomControl: false,
      zoomAnimation: true,
      fadeAnimation: true,
      // Nền bản đồ vẽ từ GeoJSON của trường nên không phụ thuộc dịch vụ bản đồ bên ngoài.
      attributionControl: false,
    });
    L.control.attribution({ prefix: false }).addAttribution(MAP_ATTRIBUTION).addTo(map);

    const layerGroup = L.featureGroup().addTo(map);
    leafletMapRef.current = map;
    leafletLayerGroupRef.current = layerGroup;

    return () => {
      map.remove();
      leafletMapRef.current = null;
      leafletLayerGroupRef.current = null;
      latestBoundsRef.current = null;
      hasFitInitialBoundsRef.current = false;
    };
  }, []);

  useEffect(() => {
    const map = leafletMapRef.current;
    const layerGroup = leafletLayerGroupRef.current;
    if (!map || !layerGroup) return undefined;

    let cancelled = false;

    const fitVisibleLayers = () => {
      // Lớp đường sá kéo dài ra ngoài trường, nên canh theo ranh giới campus chứ không theo mọi lớp.
      const bounds = getCampusBounds();
      if (bounds.isValid()) {
        latestBoundsRef.current = bounds;
        if (!hasFitInitialBoundsRef.current) {
          map.fitBounds(bounds, FIT_OPTIONS);
          hasFitInitialBoundsRef.current = true;
        }
      }
    };

    const renderStationFallback = () => {
      layerGroup.clearLayers();
      addStationMarkers(layerGroup, visibleStations, {
        editingStationId: editingPosition ? effectiveSelectedStationId : null,
        onDraftPosition: (stationId, position) => {
          setSelectedStationId(stationId);
          setDraftPosition(position);
        },
        onSelect: station => selectStation(station, true),
        selectedStationId: effectiveSelectedStationId,
      });
      fitVisibleLayers();
    };

    const visibleLayerConfigs = geoJsonLayers.filter(layer => enabledLayers.has(layer.id));
    if (typeof window === "undefined" || typeof window.fetch !== "function") {
      renderStationFallback();
      return undefined;
    }

    // Mỗi lần chọn hoặc kéo thùng đều vẽ lại, nên giữ dữ liệu đã tải để bản đồ không chớp.
    const cache = geoJsonCacheRef.current;
    const loadLayer = layer => {
      if (cache.has(layer.id)) return Promise.resolve({ layer, data: cache.get(layer.id) });
      return window.fetch(layer.url).then(response => {
        if (!response.ok) throw new Error(`Không tải được ${layer.url}`);
        return response.json();
      }).then(data => {
        cache.set(layer.id, data);
        return { layer, data };
      });
    };

    Promise.all(visibleLayerConfigs.map(loadLayer)).then(results => {
      if (cancelled) return;

      layerGroup.clearLayers();
      results.forEach(({ layer, data }) => {
        L.geoJSON(data, {
          coordsToLatLng: utmToLatLng,
          style: () => ({
            color: layer.color,
            weight: layer.weight,
            opacity: layer.opacity ?? 1,
            fillColor: layer.fillColor,
            fillOpacity: layer.fillOpacity ?? 0,
            dashArray: layer.dashArray,
          }),
          pointToLayer: (feature, latLng) => L.circleMarker(latLng, {
            radius: 4,
            color: layer.color,
            fillColor: layer.fillColor || layer.color,
            fillOpacity: 0.75,
            weight: 1,
          }),
          onEachFeature: (feature, featureLayer) => {
            const properties = feature.properties || {};
            if (properties.height) featureLayer.bindTooltip(`Tòa nhà cao ${properties.height}m`);
            if (properties.elevation) featureLayer.bindTooltip(`Cao độ ${properties.elevation}m`);
          },
        }).addTo(layerGroup);
      });

      addStationMarkers(layerGroup, visibleStations, {
        editingStationId: editingPosition ? effectiveSelectedStationId : null,
        onDraftPosition: (stationId, position) => {
          setSelectedStationId(stationId);
          setDraftPosition(position);
        },
        onSelect: station => selectStation(station, true),
        selectedStationId: effectiveSelectedStationId,
      });
      fitVisibleLayers();
    }).catch(error => {
      if (cancelled) return;
      renderStationFallback();
    });

    return () => {
      cancelled = true;
    };
  }, [editingPosition, effectiveSelectedStationId, enabledLayers, selectStation, visibleStations]);

  useEffect(() => {
    const map = leafletMapRef.current;
    if (!map || !editingPosition || !selectedStation) return undefined;

    const updateMapPositionDraft = event => {
      if (!event.latlng) return;
      setDraftPosition(latLngToStationPosition(event.latlng));
    };

    const stopMapPositionDrag = () => {
      map.off("mousemove", updateMapPositionDraft);
    };

    const startMapPositionDrag = event => {
      if (event.originalEvent) L.DomEvent.preventDefault(event.originalEvent);
      updateMapPositionDraft(event);
      map.on("mousemove", updateMapPositionDraft);
      map.once("mouseup", stopMapPositionDrag);
    };

    map.dragging.disable();
    map.getContainer().classList.add("is-position-editing");
    map.on("mousedown", startMapPositionDrag);

    return () => {
      map.off("mousedown", startMapPositionDrag);
      map.off("mousemove", updateMapPositionDraft);
      map.off("mouseup", stopMapPositionDrag);
      map.dragging.enable();
      map.getContainer().classList.remove("is-position-editing");
    };
  }, [editingPosition, selectedStation]);

  const zoomIn = () => {
    leafletMapRef.current?.zoomIn(1, { animate: true });
  };

  const zoomOut = () => {
    leafletMapRef.current?.zoomOut(1, { animate: true });
  };

  const resetView = () => {
    if (latestBoundsRef.current?.isValid()) {
      leafletMapRef.current?.fitBounds(latestBoundsRef.current, FIT_OPTIONS);
    }
  };

  const toggleLayer = layerId => {
    setEnabledLayers(current => {
      const next = new Set(current);
      if (next.has(layerId)) next.delete(layerId);
      else next.add(layerId);
      return next;
    });
  };

  const startPositionEdit = () => {
    if (!selectedStation) return;
    setDraftPosition({ x: selectedStation.x, y: selectedStation.y });
    setEditingPosition(true);
    setPositionError("");
  };

  const cancelPositionEdit = () => {
    if (!selectedStation) return;
    setDraftPosition({ x: selectedStation.x, y: selectedStation.y });
    setEditingPosition(false);
    setPositionError("");
  };

  const nudgeDraftPosition = useCallback((deltaX, deltaY) => {
    if (!selectedStation) return;
    setDraftPosition(current => {
      const base = current || { x: selectedStation.x, y: selectedStation.y };
      return {
        x: roundedPercent(base.x + deltaX),
        y: roundedPercent(base.y + deltaY),
      };
    });
    setPositionError("");
  }, [selectedStation]);

  const resetDraftPosition = useCallback(() => {
    if (!selectedStation) return;
    setDraftPosition({ x: selectedStation.x, y: selectedStation.y });
    setPositionError("");
  }, [selectedStation]);

  const confirmPositionEdit = async () => {
    if (!selectedStation || !draftPosition || !onUpdateBinPosition) return;
    setSavingPosition(true);
    setPositionError("");
    try {
      const updatedStation = await onUpdateBinPosition(selectedStation, { mapX: draftPosition.x, mapY: draftPosition.y });
      setDraftPosition({
        x: readPercent(updatedStation?.mapX ?? draftPosition.x, draftPosition.x),
        y: readPercent(updatedStation?.mapY ?? draftPosition.y, draftPosition.y),
      });
      setEditingPosition(false);
    } catch (error) {
      setPositionError("Không lưu được vị trí. Kiểm tra kết nối rồi thử lại.");
    } finally {
      setSavingPosition(false);
    }
  };

  return (
    <section className="eg-card eg-campus-card eg-gis-panel" aria-labelledby="campus-map-title">
      <div className="eg-card-head compact eg-gis-intro">
        <div>
          <h2 id="campus-map-title">Bản đồ GIS campus</h2>
          <p>Chọn một điểm trên bản đồ hoặc trong danh sách để xem chi tiết và chỉnh vị trí.</p>
        </div>
        <span className="eg-map-count"><Trash size={16} aria-hidden="true" /> {stations.length} điểm</span>
      </div>

      <div className="eg-gis-map-frame">
        <div className="eg-gis-map-head">
          <h3>Dữ liệu Quy hoạch Khuôn viên</h3>
          <div className="eg-gis-map-actions">
            <div className="eg-gis-layer-legend" aria-label="Chú giải lớp GIS">
              {gisLegend.map(item => (
                <span key={item.id} className={item.className}>
                  <i aria-hidden="true" />
                  {item.label}
                </span>
              ))}
            </div>
            <button
              type="button"
              className="eg-layer-drawer-toggle"
              aria-expanded={layerPanelOpen}
              aria-controls="gis-layer-panel"
              aria-label={layerPanelOpen ? "Ẩn lớp bản đồ" : "Hiện lớp bản đồ"}
              onClick={() => setLayerPanelOpen(current => !current)}
            >
              <SlidersHorizontal size={17} aria-hidden="true" />
              <span>{layerPanelOpen ? "Ẩn lớp" : "Lớp bản đồ"}</span>
            </button>
          </div>
        </div>

        {layerPanelOpen && (
          <div id="gis-layer-panel" className="eg-map-layer-toggle" aria-label="Bảng bật tắt lớp GIS">
            <span>Lớp hiển thị</span>
            {geoJsonLayers.map(layer => (
              <button
                key={layer.id}
                type="button"
                aria-label={`Lớp ${layer.label.toLowerCase()}`}
                aria-pressed={enabledLayers.has(layer.id)}
                disabled={layer.countLabel.startsWith("0")}
                onClick={() => toggleLayer(layer.id)}
              >
                {layer.label}
              </button>
            ))}
          </div>
        )}

      <div className="eg-campus-map">
        <div className="eg-map-controls" aria-label="Điều khiển bản đồ">
          <button type="button" aria-label="Phóng to bản đồ" onClick={zoomIn}><Plus size={16} aria-hidden="true" /></button>
          <button type="button" aria-label="Thu nhỏ bản đồ" onClick={zoomOut}><Minus size={16} aria-hidden="true" /></button>
        </div>

        <button type="button" className="eg-map-reset" aria-label="Căn giữa campus" onClick={resetView}>
          <Crosshair size={17} aria-hidden="true" />
          <span>Căn giữa</span>
        </button>

        <div className="eg-leaflet-shell">
          <div ref={mapElementRef} className="eg-leaflet-map" role="application" aria-label="Bản đồ GIS khuôn viên trường" />
        </div>
      </div>
      </div>

      <div className="eg-map-detail-grid" aria-label="Chi tiết điểm đặt thùng rác">
        <div className="eg-map-station-list" aria-label="Danh sách điểm đặt thùng rác">
          {stations.map(station => {
            const statusText = STATUS_LABELS[station.status] || station.status;
            return (
              <button
                key={station.id}
                type="button"
                className={station.id === effectiveSelectedStationId ? "is-selected" : ""}
                aria-label={`Chọn thùng ${station.id}`}
                aria-pressed={station.id === effectiveSelectedStationId}
                onClick={() => selectStation(station, true)}
              >
                <span style={{ "--group-color": getGroupColor(station.binGroup) }} />
                <strong>{station.name}</strong>
                <small>{statusText}{station.openFeedbackCount ? ` - ${station.openFeedbackCount} cảnh báo` : ""}</small>
              </button>
            );
          })}
        </div>

        <article className="eg-map-detail-panel" aria-live="polite">
          {selectedStation ? (
            <>
              <div className="eg-map-detail-head">
                <div>
                  <h3>{selectedStation.name}</h3>
                </div>
                <StatusBadge group={selectedStation.binGroup}>{selectedStation.binGroup}</StatusBadge>
              </div>

              <dl className="eg-map-detail-list">
                <div><dt>Vị trí</dt><dd>{selectedStation.location}</dd></div>
                <div><dt>Khu vực</dt><dd>{selectedStation.zone}</dd></div>
                <div><dt>Trạng thái</dt><dd>{STATUS_LABELS[selectedStation.status] || selectedStation.status}</dd></div>
                <div><dt>Mức đầy</dt><dd>Sức chứa {selectedStation.capacity}% - {capacityTone(selectedStation.capacity)}</dd></div>
                <div><dt>Mã QR</dt><dd>{selectedStation.qrCode}</dd></div>
                <div><dt>Phản hồi</dt><dd>{openSelectedFeedbackCount} phản hồi mở</dd></div>
              </dl>

              <div className="eg-map-position-box">
                <div>
                  <span>Tọa độ mô phỏng</span>
                  <strong>X {roundedPercent(draftPosition?.x ?? selectedStation.x)}% · Y {roundedPercent(draftPosition?.y ?? selectedStation.y)}%</strong>
                </div>
                {hasPositionChanges && <span className="eg-position-dirty">Có thay đổi vị trí</span>}
              </div>

              <div className="eg-map-position-actions" aria-label="Chỉnh vị trí điểm thùng">
                {!editingPosition ? (
                  <button type="button" className="eg-secondary-btn" onClick={startPositionEdit}>
                    <ArrowsOutCardinal size={16} aria-hidden="true" />
                    Chỉnh vị trí
                  </button>
                ) : (
                  <>
                    <span className="eg-map-drag-hint">Dùng tay cầm hoặc kéo marker trên bản đồ để chỉnh vị trí thùng.</span>
                    <div className="eg-map-gamepad" aria-label="Tay cầm chỉnh vị trí thùng">
                      <button type="button" className="is-up" aria-label="Di chuyển lên trên" disabled={savingPosition} onClick={() => nudgeDraftPosition(0, -POSITION_NUDGE_STEP)}>
                        <CaretUp size={17} aria-hidden="true" />
                      </button>
                      <button type="button" className="is-left" aria-label="Di chuyển sang trái" disabled={savingPosition} onClick={() => nudgeDraftPosition(-POSITION_NUDGE_STEP, 0)}>
                        <CaretLeft size={17} aria-hidden="true" />
                      </button>
                      <button type="button" className="is-center" aria-label="Đưa về vị trí ban đầu" disabled={savingPosition} onClick={resetDraftPosition}>
                        <Crosshair size={16} aria-hidden="true" />
                      </button>
                      <button type="button" className="is-right" aria-label="Di chuyển sang phải" disabled={savingPosition} onClick={() => nudgeDraftPosition(POSITION_NUDGE_STEP, 0)}>
                        <CaretRight size={17} aria-hidden="true" />
                      </button>
                      <button type="button" className="is-down" aria-label="Di chuyển xuống dưới" disabled={savingPosition} onClick={() => nudgeDraftPosition(0, POSITION_NUDGE_STEP)}>
                        <CaretDown size={17} aria-hidden="true" />
                      </button>
                    </div>
                    <button type="button" className="eg-primary-btn" aria-label="Xác nhận vị trí" disabled={savingPosition || !hasPositionChanges} onClick={confirmPositionEdit}>
                      <CheckCircle size={16} aria-hidden="true" />
                      {savingPosition ? "Đang lưu..." : "Xác nhận vị trí"}
                    </button>
                    <button type="button" className="eg-secondary-btn" aria-label="Hủy thay đổi vị trí" disabled={savingPosition} onClick={cancelPositionEdit}>
                      <XCircle size={16} aria-hidden="true" />
                      Hủy
                    </button>
                  </>
                )}
              </div>
              {positionError && <p className="eg-inline-error">{positionError}</p>}

              <div className="eg-map-feedback-list">
                <span>Phản hồi liên quan</span>
                {selectedFeedback.length ? selectedFeedback.map(item => (
                  <p key={item.id}>{item.message}</p>
                )) : <p>Chưa có phản hồi cho điểm này.</p>}
              </div>
            </>
          ) : <p>Chưa có điểm thùng để hiển thị.</p>}
        </article>
      </div>

      <div className="eg-map-summary" aria-label="Tóm tắt trạng thái bản đồ">
        <span>{activeCount} điểm hoạt động</span>
        <span>{maintenanceCount} điểm cần kiểm tra</span>
        <span className={openFeedbackCount ? "is-warning" : ""}>{openFeedbackCount} phản hồi cần xử lý</span>
      </div>
      <div className="eg-map-legend" aria-label="Chú giải nhóm thùng">
        {BIN_GROUPS.map(group => <span key={group.id} style={{ "--group-color": group.color }}>{group.label}</span>)}
      </div>
    </section>
  );
}
