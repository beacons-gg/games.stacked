import { WORLD_CONFIG } from '@/world/config';
import { Camera, Map, Marker } from '@maplibre/maplibre-react-native';
import { StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '@/theme';
import { ME_DOT, pinAnchor, pinColor, sortPins, type MapPin, type WorldMapProps } from './world-map-shared';

export { mePin } from './world-map-shared';
export type { MapPin, WorldMapProps };

/** The World map (native): MapLibre in the game’s own colours (src/world/map-style.ts). Web uses world-map.web.tsx. */
export function WorldMap({ center, zoom = 13, pins = [], onPinPress, onMoved, style }: WorldMapProps) {
  return (
    <View style={[styles.wrap, style]}>
      <Map
        mapStyle={WORLD_CONFIG.mapStyle}
        logo={false}
        attribution
        // Set even though it's the default: only an explicit dragPan makes the Android map keep a drag from
        // the screen's ScrollView (MLRNMapView.onTouchEvent), so without it vertical drags scroll the page.
        dragPan
        onRegionDidChange={onMoved ? (e) => e.nativeEvent.userInteraction && onMoved({ lat: e.nativeEvent.center[1], lng: e.nativeEvent.center[0] }) : undefined}
      >
        <Camera initialViewState={{ center: [center.lng, center.lat], zoom }} />
        {sortPins(pins).map((p) => (
          <Marker
            key={p.id}
            id={p.id}
            lngLat={[p.lng, p.lat]}
            anchor={pinAnchor(p)}
            // The Marker itself takes the press: touchables inside a native marker don't receive it on Android.
            onPress={onPinPress && p.kind !== 'me' ? () => onPinPress(p.id) : undefined}
          >
            {p.kind === 'me' ? (
              <View accessibilityLabel={p.label} style={[styles.me, { backgroundColor: pinColor(p) }]} />
            ) : (
              <View accessibilityLabel={p.label} style={[styles.pin, { backgroundColor: pinColor(p), opacity: p.dim ? 0.5 : 1 }]}>
                <Text style={styles.pinText} numberOfLines={1}>
                  {p.label}
                </Text>
              </View>
            )}
          </Marker>
        ))}
      </Map>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { height: 260, borderRadius: radius, overflow: 'hidden', borderWidth: 1, borderColor: colors.line },
  pin: { borderRadius: radius, paddingHorizontal: 8, paddingVertical: 4, maxWidth: 160 },
  pinText: { color: colors.bgDeep, fontWeight: '900', fontSize: 12 },
  me: { width: ME_DOT, height: ME_DOT, borderRadius: ME_DOT / 2, borderWidth: 2, borderColor: colors.text },
});
