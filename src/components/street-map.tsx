import { colors, radius, textGlyphs } from '@/theme';
import { Camera, GeoJSONSource, Layer, Map, Marker, type CameraRef } from '@maplibre/maplibre-react-native';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  accuracyData,
  ACCURACY_FILL,
  blockKey,
  blockLook,
  dotData,
  DOTS,
  GRID_FILL,
  GRID_LINE,
  gridData,
  detailAt,
  HINT_H,
  MAP_CARD_H,
  MAP_CARD_W,
  SMALL_CARD_H,
  SMALL_CARD_W,
  STREET_MAX_ZOOM,
  STREET_MIN_ZOOM,
  STREET_ZOOM,
  type StreetMapBlock,
  type StreetMapProps,
} from './street-map-shared';
import { ME_DOT, NATIVE_MAP_STYLE } from './world-map-shared';
import { streetCell } from '@/world/street';

/**
 * The Street Deal map (native): the blocks around the player as a grid, each
 * with today's card lying on it. Web uses street-map.web.tsx.
 */
export function StreetMap({ center, you, blocks, selected, onBlockPress, onMoved, detail, onDetail, top = 0, panel = 0, style }: StreetMapProps) {
  const camera = useRef<CameraRef>(null);
  // Where the map opens; later centres (and a changed header) ease in below.
  const [first] = useState(center);
  useEffect(() => {
    camera.current?.easeTo({ center: [center.lng, center.lat], padding: { top }, duration: 500 });
  }, [center.lat, center.lng, top]);
  const grid = useMemo(() => gridData(blocks, selected, detail), [blocks, selected, detail]);
  const dots = useMemo(() => dotData(blocks, detail), [blocks, detail]);
  const circle = useMemo(() => accuracyData(you), [you]);
  // One press handler for every marker, so a marker only redraws when what it shows changes.
  const press = useRef(onBlockPress);
  useEffect(() => {
    press.current = onBlockPress;
  }, [onBlockPress]);
  const onPress = useCallback((cell: string) => press.current(cell), []);
  // Starting up, the map can report its furthest zoom before it opens at STREET_ZOOM, and (iOS) not report that until
  // it's moved. So nothing counts until it has reported a zoom as close as the one it opens at: until then, cards.
  const opened = useRef(false);
  const zoomed = (zoom: number) => {
    const next = detailAt(zoom, detail);
    if (next === 'card') opened.current = true;
    if (opened.current && next !== detail) onDetail(next);
  };
  return (
    <View style={[styles.wrap, style]}>
      <Map
        mapStyle={NATIVE_MAP_STYLE}
        logo={false}
        attribution
        attributionPosition={{ bottom: panel + 4, right: 8 }}
        // As in WorldMap: an explicit dragPan keeps an Android drag on the map.
        dragPan
        // Android: a TextureView draws the map in the same frame as the cards (Markers are Android views
        // moved each map frame); the default SurfaceView shows on its own, so the cards trailed a drag.
        androidView="texture"
        // Anywhere on a block picks it, not only its card.
        onPress={(e) => onPress(streetCell({ lng: e.nativeEvent.lngLat[0], lat: e.nativeEvent.lngLat[1] }))}
        onRegionIsChanging={(e) => zoomed(e.nativeEvent.zoom)}
        onRegionDidChange={(e) => {
          zoomed(e.nativeEvent.zoom);
          if (e.nativeEvent.userInteraction) onMoved?.({ lat: e.nativeEvent.center[1], lng: e.nativeEvent.center[0] });
        }}
      >
        <Camera ref={camera} initialViewState={{ center: [first.lng, first.lat], zoom: STREET_ZOOM, padding: { top } }} minZoom={STREET_MIN_ZOOM} maxZoom={STREET_MAX_ZOOM} />
        <GeoJSONSource id="street-grid" data={grid}>
          <Layer type="fill" id="street-fill" paint={GRID_FILL as never} />
          <Layer type="line" id="street-line" paint={GRID_LINE as never} />
        </GeoJSONSource>
        <GeoJSONSource id="street-dots" data={dots}>
          <Layer type="circle" id="street-dots" paint={DOTS as never} />
        </GeoJSONSource>
        <GeoJSONSource id="street-you" data={circle}>
          <Layer type="fill" id="street-accuracy" paint={ACCURACY_FILL} />
        </GeoJSONSource>
        {/* You first, so the card on your own block draws over your dot and stays readable. */}
        {you ? (
          <Marker id="me" lngLat={[you.lng, you.lat]} anchor="center">
            <View accessibilityLabel="You" style={styles.me} />
          </Marker>
        ) : null}
        {detail === 'dot' ? null : blocks.map((b) => <BlockMarker key={`${b.cell}-${detail}`} block={b} small={detail === 'small'} selected={b.cell === selected} onPress={onPress} />)}
      </Map>
    </View>
  );
}

type BlockMarkerProps = { block: StreetMapBlock; small: boolean; selected: boolean; onPress: (cell: string) => void };

/** A block's marker, redrawn only when what it shows changes (blockKey): walking redraws the few blocks that came into reach, not all fifty. */
const BlockMarker = memo(
  function BlockMarker({ block, small, selected, onPress }: BlockMarkerProps) {
    const look = blockLook(block, selected);
    if (small) {
      // Hundreds can be on the map: as few views as it takes.
      return (
        <Marker id={`${block.cell}-small`} lngLat={[block.center.lng, block.center.lat]} anchor="center" onPress={() => onPress(block.cell)}>
          <View accessibilityLabel={look.label} style={styles.smallMarker}>
            <View style={[styles.small, { backgroundColor: look.face, borderColor: look.edge, borderWidth: Math.min(look.edgeWidth, 2) }, block.taken && styles.taken]}>
              <Text allowFontScaling={false} style={[styles.smallText, { color: look.ink }]}>
                {textGlyphs(`${look.top}\n`)}
                <Text style={{ color: look.bottomInk }}>{textGlyphs(look.bottom)}</Text>
              </Text>
            </View>
            {look.hint ? <View style={styles.smallHint} /> : null}
          </View>
        </Marker>
      );
    }
    return (
      <Marker id={block.cell} lngLat={[block.center.lng, block.center.lat]} anchor="center" onPress={() => onPress(block.cell)}>
        <View style={styles.marker} accessibilityLabel={look.label}>
          <View style={styles.hintRow}>
            {look.hint ? (
              <View style={styles.hint}>
                <Text style={styles.hintText} numberOfLines={1}>
                  {look.hint}
                </Text>
              </View>
            ) : null}
          </View>
          <View style={[styles.card, { backgroundColor: look.face, borderColor: look.edge, borderWidth: look.edgeWidth }, look.lit && styles.lit, block.taken && styles.taken]}>
            <Text style={[styles.top, { color: look.ink }]} numberOfLines={1} adjustsFontSizeToFit>
              {textGlyphs(look.top)}
            </Text>
            <Text style={[styles.bottom, { color: look.bottomInk }]}>{textGlyphs(look.bottom)}</Text>
            {block.taken ? <Text style={styles.tick}>✓</Text> : null}
          </View>
        </View>
      </Marker>
    );
  },
  (a: BlockMarkerProps, b: BlockMarkerProps) => a.onPress === b.onPress && blockKey(a.block, a.selected) === blockKey(b.block, b.selected) && a.block.cell === b.block.cell,
);

const styles = StyleSheet.create({
  wrap: { borderRadius: radius, overflow: 'hidden', borderWidth: 1, borderColor: colors.line },
  marker: { alignItems: 'center', width: 72, paddingBottom: HINT_H },
  hintRow: { height: HINT_H, justifyContent: 'flex-end' },
  hint: { backgroundColor: colors.gold, borderRadius: 3, paddingHorizontal: 4, marginBottom: 1 },
  hintText: { color: colors.bgDeep, fontSize: 8, fontWeight: '900', letterSpacing: 0.4 },
  card: { width: MAP_CARD_W, height: MAP_CARD_H, borderRadius: 3, alignItems: 'center', justifyContent: 'center' },
  lit: { transform: [{ scale: 1.15 }], shadowColor: colors.goldEdge, shadowOpacity: 0.9, shadowRadius: 8, shadowOffset: { width: 0, height: 0 }, elevation: 6 },
  // Room for the hint's dot: Android draws nothing outside a marker.
  smallMarker: { padding: 5 },
  small: { width: SMALL_CARD_W, height: SMALL_CARD_H, borderRadius: 3, alignItems: 'center', justifyContent: 'center' },
  smallText: { fontSize: 9, fontWeight: '900', lineHeight: 11, textAlign: 'center', includeFontPadding: false },
  smallHint: { position: 'absolute', top: 0, right: 0, width: 10, height: 10, borderRadius: 5, backgroundColor: colors.gold, borderWidth: 1.5, borderColor: colors.bgDeep },
  taken: { opacity: 0.35 },
  top: { fontSize: 12, fontWeight: '900', lineHeight: 14 },
  bottom: { fontSize: 11, fontWeight: '900', lineHeight: 13 },
  tick: { position: 'absolute', right: -6, bottom: -6, color: colors.gold, fontSize: 14, fontWeight: '900' },
  // The same dot as on the World map.
  me: { width: ME_DOT, height: ME_DOT, borderRadius: ME_DOT / 2, backgroundColor: colors.chips, borderWidth: 2, borderColor: colors.text },
});
