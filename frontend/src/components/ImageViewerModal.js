import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  Modal,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const SCALE_STEP = 0.5;

export default function ImageViewerModal({ visible, imageUri, caption, onClose }) {
  const insets = useSafeAreaInsets();
  const [scale, setScale] = useState(MIN_SCALE);
  const scaleRef = useRef(MIN_SCALE);
  const scaleValue = useRef(new Animated.Value(MIN_SCALE)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const translateXRef = useRef(0);
  const translateYRef = useRef(0);
  const viewportSize = useRef({ width: 0, height: 0 });
  const imageSize = useRef({ width: 0, height: 0 });
  const pinchStart = useRef(null);
  const panStart = useRef(null);

  const getPanLimits = useCallback((nextScale) => {
    const { width, height } = viewportSize.current;
    const source = imageSize.current;
    if (!width || !height || !source.width || !source.height) {
      return { x: 0, y: 0 };
    }

    const fitScale = Math.min(width / source.width, height / source.height);
    return {
      x: Math.max(0, (source.width * fitScale * nextScale - width) / 2),
      y: Math.max(0, (source.height * fitScale * nextScale - height) / 2),
    };
  }, []);

  const applyTransform = useCallback((nextScale, nextX = translateXRef.current, nextY = translateYRef.current) => {
    const boundedScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, nextScale));
    const limits = getPanLimits(boundedScale);
    const boundedX = Math.max(-limits.x, Math.min(limits.x, nextX));
    const boundedY = Math.max(-limits.y, Math.min(limits.y, nextY));

    scaleRef.current = boundedScale;
    translateXRef.current = boundedX;
    translateYRef.current = boundedY;
    scaleValue.setValue(boundedScale);
    translateX.setValue(boundedX);
    translateY.setValue(boundedY);
    setScale(boundedScale);
  }, [getPanLimits, scaleValue, translateX, translateY]);

  const getTouches = (event) => event.nativeEvent.touches || [];
  const getTouchDistance = (touches) => {
    const dx = touches[0].locationX - touches[1].locationX;
    const dy = touches[0].locationY - touches[1].locationY;
    return Math.sqrt(dx * dx + dy * dy);
  };
  const getTouchCenter = (touches) => ({
    x: (touches[0].locationX + touches[1].locationX) / 2,
    y: (touches[0].locationY + touches[1].locationY) / 2,
  });

  const startPinch = (touches) => {
    const center = getTouchCenter(touches);
    const distance = getTouchDistance(touches);
    if (distance <= 0) return;

    pinchStart.current = {
      distance,
      scale: scaleRef.current,
      anchorX: (center.x - viewportSize.current.width / 2 - translateXRef.current)
        / scaleRef.current,
      anchorY: (center.y - viewportSize.current.height / 2 - translateYRef.current)
        / scaleRef.current,
    };
  };

  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: (event) => (
      getTouches(event).length > 1 || scaleRef.current > MIN_SCALE
    ),
    onMoveShouldSetPanResponder: (event) => (
      getTouches(event).length > 1 || scaleRef.current > MIN_SCALE
    ),
    onPanResponderGrant: (event) => {
      const touches = getTouches(event);
      if (touches.length > 1) {
        startPinch(touches);
      } else if (touches.length === 1) {
        panStart.current = {
          x: touches[0].pageX,
          y: touches[0].pageY,
          translateX: translateXRef.current,
          translateY: translateYRef.current,
        };
      }
    },
    onPanResponderStart: (event) => {
      const touches = getTouches(event);
      if (touches.length > 1) {
        startPinch(touches);
      } else if (touches.length === 1 && scaleRef.current > MIN_SCALE) {
        panStart.current = {
          x: touches[0].pageX,
          y: touches[0].pageY,
          translateX: translateXRef.current,
          translateY: translateYRef.current,
        };
      }
    },
    onPanResponderMove: (event) => {
      const touches = getTouches(event);
      if (touches.length > 1 && pinchStart.current) {
        const center = getTouchCenter(touches);
        const nextScale = pinchStart.current.scale
          * getTouchDistance(touches) / pinchStart.current.distance;
        const boundedScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, nextScale));
        applyTransform(
          boundedScale,
          center.x - viewportSize.current.width / 2
            - pinchStart.current.anchorX * boundedScale,
          center.y - viewportSize.current.height / 2
            - pinchStart.current.anchorY * boundedScale,
        );
      } else if (touches.length === 1 && panStart.current) {
        applyTransform(
          scaleRef.current,
          panStart.current.translateX + touches[0].pageX - panStart.current.x,
          panStart.current.translateY + touches[0].pageY - panStart.current.y,
        );
      }
    },
    onPanResponderEnd: (event) => {
      const touches = getTouches(event);
      if (touches.length === 1 && scaleRef.current > MIN_SCALE) {
        panStart.current = {
          x: touches[0].pageX,
          y: touches[0].pageY,
          translateX: translateXRef.current,
          translateY: translateYRef.current,
        };
      }
    },
    onPanResponderRelease: () => {
      pinchStart.current = null;
      panStart.current = null;
    },
    onPanResponderTerminationRequest: () => false,
  }), [applyTransform]);

  useEffect(() => {
    applyTransform(MIN_SCALE, 0, 0);
    imageSize.current = { width: 0, height: 0 };
  }, [visible, imageUri, applyTransform]);

  const zoomIn = () => applyTransform(scaleRef.current + SCALE_STEP);
  const zoomOut = () => applyTransform(scaleRef.current - SCALE_STEP);
  const canZoomOut = scale > MIN_SCALE;
  const canZoomIn = scale < MAX_SCALE;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.container}>
        <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
          <Text style={styles.caption} numberOfLines={1}>{caption || 'Photo'}</Text>
          <TouchableOpacity
            onPress={onClose}
            style={styles.closeButton}
            accessibilityRole="button"
            accessibilityLabel="Close photo viewer"
          >
            <Ionicons name="close" size={26} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <View
          style={styles.imageViewport}
          onLayout={(event) => {
            const { width, height } = event.nativeEvent.layout;
            viewportSize.current = { width, height };
          }}
        >
          {imageUri ? (
            <Animated.View
              style={[
                styles.gestureSurface,
                {
                  transform: [
                    { translateX },
                    { translateY },
                    { scale: scaleValue },
                  ],
                },
              ]}
              {...panResponder.panHandlers}
            >
              <Image
                source={{ uri: imageUri }}
                style={styles.image}
                resizeMode="contain"
                onLoad={(event) => {
                  const { width, height } = event.nativeEvent.source;
                  imageSize.current = { width, height };
                }}
                accessible
                accessibilityLabel={caption || 'Photo'}
              />
            </Animated.View>
          ) : null}
        </View>

        <View style={[styles.controls, { paddingBottom: insets.bottom + 16 }]}>
          <TouchableOpacity
            onPress={zoomOut}
            disabled={!canZoomOut}
            style={[styles.zoomButton, !canZoomOut && styles.disabledButton]}
            accessibilityRole="button"
            accessibilityLabel="Zoom out"
          >
            <Ionicons name="remove" size={24} color="#FFFFFF" />
          </TouchableOpacity>
          <Text style={styles.zoomLabel}>{Math.round(scale * 100)}%</Text>
          <TouchableOpacity
            onPress={zoomIn}
            disabled={!canZoomIn}
            style={[styles.zoomButton, !canZoomIn && styles.disabledButton]}
            accessibilityRole="button"
            accessibilityLabel="Zoom in"
          >
            <Ionicons name="add" size={24} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  caption: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    marginRight: 12,
  },
  closeButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageViewport: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  gestureSurface: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 20,
    paddingTop: 12,
  },
  zoomButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    backgroundColor: '#292929',
  },
  disabledButton: {
    opacity: 0.4,
  },
  zoomLabel: {
    minWidth: 52,
    color: '#FFFFFF',
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '700',
  },
});
