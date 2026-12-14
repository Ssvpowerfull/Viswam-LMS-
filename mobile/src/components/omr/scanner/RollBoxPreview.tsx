import { useEffect, useState } from 'react';
import { Image, Text, View } from 'react-native';

type Region = { x: number; y: number; w: number; h: number };

/** Close-up of the sheet's roll box: the handwritten digits above the bubbles, so the teacher
 * can see when a child bubbled a different roll from the one they wrote (4 of 31 real sheets). */
export function RollBoxPreview({ uri, region, textColor }: { uri: string; region: Region; textColor: string }) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [boxWidth, setBoxWidth] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setFailed(false);
    Image.getSize(uri, (width, height) => live && setSize({ width, height }), () => live && setFailed(true));
    return () => { live = false; };
  }, [uri]);
  if (failed) return <Text style={{ color: textColor, fontSize: 12 }}>Roll box image unavailable — check the paper.</Text>;
  const imageWidth = boxWidth / region.w;
  const imageHeight = size ? imageWidth * (size.height / size.width) : 0;
  const boxHeight = imageHeight * region.h;
  return (
    <View
      accessible
      accessibilityLabel="Roll number box from the sheet: compare the written digits with the filled bubbles"
      onLayout={(e) => setBoxWidth(e.nativeEvent.layout.width)}
      style={{ width: '100%', height: size && boxWidth ? boxHeight : 1, overflow: 'hidden', borderRadius: 6, marginTop: 6 }}
    >
      {size && boxWidth ? (
        <Image
          source={{ uri }}
          style={{ position: 'absolute', width: imageWidth, height: imageHeight, left: -region.x * imageWidth, top: -region.y * imageHeight }}
        />
      ) : null}
    </View>
  );
}
