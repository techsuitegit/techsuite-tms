"use client";

import { computeGeometryMetrics } from "@/app/ui-services/ui-api-linkservice/dg-restriction-zones";

/** Read-only SVG preview — no tiles, no draw/edit handles (UI-03, UI-09). */
export function DgGeometryPreview({ geometryText }: { geometryText: string }) {
  const metrics = computeGeometryMetrics(geometryText);
  if (!metrics.ring?.length) {
    return (
      <div className="flex min-h-[180px] items-center justify-center rounded-xl border border-dashed border-[color:var(--enterprise-border)] bg-[color-mix(in_srgb,var(--chrome-from)_35%,white)] px-4 text-center text-sm text-[var(--chrome-muted)]">
        Map preview is blank until a parseable GeoJSON Polygon is pasted.
      </div>
    );
  }

  const lons = metrics.ring.map((point) => point[0] ?? 0);
  const lats = metrics.ring.map((point) => point[1] ?? 0);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const pad = 0.08;
  const width = Math.max(maxLon - minLon, 1e-6);
  const height = Math.max(maxLat - minLat, 1e-6);
  const points = metrics.ring
    .map(([lon = 0, lat = 0]) => {
      const x = ((lon - minLon) / width) * (1 - 2 * pad) + pad;
      const y = 1 - (((lat - minLat) / height) * (1 - 2 * pad) + pad);
      return `${(x * 100).toFixed(2)},${(y * 100).toFixed(2)}`;
    })
    .join(" ");

  return (
    <div
      className="overflow-hidden rounded-xl border border-[color:var(--enterprise-border)] bg-[color-mix(in_srgb,var(--chrome-from)_40%,white)]"
      role="img"
      aria-label="Read-only geometry preview"
    >
      <svg viewBox="0 0 100 100" className="h-[180px] w-full" aria-hidden="true">
        <rect width="100" height="100" fill="transparent" />
        <polygon points={points} fill="color-mix(in srgb, var(--primary) 28%, white)" stroke="var(--primary)" strokeWidth="0.8" />
      </svg>
      <p className="border-t border-[color:var(--enterprise-border)] px-3 py-1.5 text-[11px] text-[var(--chrome-muted)]">
        Read-only preview · no draw or edit controls
      </p>
    </div>
  );
}
