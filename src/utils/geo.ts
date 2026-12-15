import type { ZoneArea } from "../models/zone.model.js";

const EARTH_RADIUS_KM = 6371.0088;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

type Position = number[];

const samePosition = (a: Position, b: Position) => a[0] === b[0] && a[1] === b[1];

// Leaflet gives open rings (the last point is not repeated). GeoJSON needs
// them closed, so the first position is added at the end when missing.
export function closeRings(coordinates: Position[][]): Position[][] {
	return coordinates.map((ring) => {
		const first = ring[0];
		const last = ring[ring.length - 1];
		return first && last && !samePosition(first, last) ? [...ring, first] : ring;
	});
}

// Approximate area of a ring on the sphere (Chamberlain & Duquette, 2007).
// Good enough to compare zones of a city; not for land surveying.
function ringAreaKm2(ring: Position[]) {
	let total = 0;
	for (let index = 0; index < ring.length - 1; index++) {
		const [lng1 = 0, lat1 = 0] = ring[index] ?? [];
		const [lng2 = 0, lat2 = 0] = ring[index + 1] ?? [];
		total += toRadians(lng2 - lng1) * (2 + Math.sin(toRadians(lat1)) + Math.sin(toRadians(lat2)));
	}
	return Math.abs((total * EARTH_RADIUS_KM * EARTH_RADIUS_KM) / 2);
}

// Outline minus holes.
export function polygonAreaKm2(area: ZoneArea) {
	const [outline = [], ...holes] = area.coordinates;
	const value = ringAreaKm2(outline) - holes.reduce((sum, hole) => sum + ringAreaKm2(hole), 0);
	return Math.round(Math.max(value, 0) * 1000) / 1000;
}
