/* ---------------------------------------------------------------------------
 * The view the mall looks out on.
 *
 * The outdoor scene is a Chilterns escarpment rather than a town: Coombe Hill
 * and Ivinghoe Beacon, beech hangers, chalk grassland and the vale below.
 * These coordinates are used for sunrise/sunset and the fallback weather when
 * the visitor has not shared a location.
 * ------------------------------------------------------------------------- */

export const VIEWPOINT = {
  name: 'Coombe Hill',
  county: 'Buckinghamshire',
  country: 'England',
  area: 'Chiltern Hills',
  latitude: 51.7453,
  longitude: -0.7714,
  elevation: 260,
}

export const VIEWPOINT_LABEL = `${VIEWPOINT.name}, ${VIEWPOINT.county} · ${VIEWPOINT.country}`
