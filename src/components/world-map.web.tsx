import 'maplibre-gl/dist/maplibre-gl.css';
import { colors, radius } from '@/theme';
import { WORLD_CONFIG } from '@/world/config';
import maplibregl from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { ME_DOT, pinAnchor, pinColors, sortPins, type MapPin, type WorldMapProps } from './world-map-shared';

export { mePin } from './world-map-shared';
export type { MapPin, WorldMapProps };

/** The World map (web): maplibre-gl in the same colours as the native MapLibre map. */
export function WorldMap({ center, zoom = 13, pins = [], onPinPress, onMoved, style }: WorldMapProps) {
  const container = useRef<View>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const onPress = useRef(onPinPress);
  const moved = useRef(onMoved);
  useEffect(() => {
    onPress.current = onPinPress;
    moved.current = onMoved;
  }, [onPinPress, onMoved]);

  // Create the map once; the initial view is where it opens, like the native Camera's initialViewState.
  useEffect(() => {
    const el = container.current as unknown as HTMLElement | null;
    if (!el) return;
    const m = new maplibregl.Map({ container: el, style: WORLD_CONFIG.mapStyle, center: [center.lng, center.lat], zoom, attributionControl: { compact: true } });
    map.current = m;
    // Start with the attribution folded to its (i) button; it opens on tap.
    m.on('load', () => el.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
    // Only moves the player made carry the browser event that caused them.
    m.on('moveend', (e) => {
      if (!e.originalEvent) return;
      const c = m.getCenter();
      moved.current?.({ lat: c.lat, lng: c.lng });
    });
    return () => {
      m.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initial view only
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    markers.current.forEach((mk) => mk.remove());
    markers.current = sortPins(pins).map((p) => {
      const { bg, border, fg } = pinColors(p);
      const el = document.createElement('button');
      el.type = 'button';
      el.setAttribute('aria-label', p.label);
      if (p.kind === 'me') {
        Object.assign(el.style, {
          width: `${ME_DOT}px`,
          height: `${ME_DOT}px`,
          borderRadius: '50%',
          background: bg,
          border: `2px solid ${border}`,
          padding: '0',
          boxShadow: `0 0 0 4px rgba(134,184,154,0.25)`,
          cursor: 'default',
        });
        return new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([p.lng, p.lat]).addTo(m);
      }
      el.textContent = p.label;
      Object.assign(el.style, {
        background: bg,
        color: fg,
        font: '900 12px system-ui, sans-serif',
        border: `1.5px solid ${border}`,
        borderRadius: `${radius}px`,
        padding: '3px 8px',
        maxWidth: '160px',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        opacity: p.dim ? '0.5' : '1',
        cursor: 'pointer',
      });
      el.addEventListener('click', () => onPress.current?.(p.id));
      return new maplibregl.Marker({ element: el, anchor: pinAnchor(p) }).setLngLat([p.lng, p.lat]).addTo(m);
    });
  }, [pins]);

  return <View ref={container} style={[styles.wrap, style]} />;
}

const styles = StyleSheet.create({
  wrap: { height: 260, borderRadius: radius, overflow: 'hidden', borderWidth: 1, borderColor: colors.line },
});
