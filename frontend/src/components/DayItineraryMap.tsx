"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import type { ItineraryItem } from "@/lib/api";

type MapPosition = object;
type MapBounds = { extend(position: MapPosition): void };
type KakaoMap = { setBounds(bounds: MapBounds): void };

type KakaoMaps = {
  load(callback: () => void): void;
  LatLng: new (latitude: number, longitude: number) => MapPosition;
  LatLngBounds: new () => MapBounds;
  Map: new (
    container: HTMLElement,
    options: { center: MapPosition; level: number },
  ) => KakaoMap;
  Marker: new (options: {
    map: KakaoMap;
    position: MapPosition;
    title: string;
  }) => { setMap(map: KakaoMap | null): void };
};

type MapItem = Pick<ItineraryItem, "place_name" | "latitude" | "longitude">;

export default function DayItineraryMap({
  items,
  label = "이날의 방문 장소 지도",
}: {
  items: MapItem[];
  label?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [maps, setMaps] = useState<KakaoMaps | null>(null);
  const [error, setError] = useState("");
  const appKey = process.env.NEXT_PUBLIC_KAKAO_MAP_JS_KEY;

  const hasCoordinates = items.some(
    (item) => item.latitude != null && item.longitude != null,
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!maps || !container) return;

    const points = items.flatMap((item) =>
      item.latitude == null || item.longitude == null
        ? []
        : [{
            position: new maps.LatLng(item.latitude, item.longitude),
            title: item.place_name,
          }],
    );

    if (points.length === 0) return;

    const map = new maps.Map(container, {
      center: points[0].position,
      level: 4,
    });
    const bounds = new maps.LatLngBounds();
    const markers = points.map(({ position, title }) => {
      bounds.extend(position);
      return new maps.Marker({ map, position, title });
    });

    if (points.length > 1) map.setBounds(bounds);

    return () => {
      markers.forEach((marker) => marker.setMap(null));
      container.replaceChildren();
    };
  }, [items, maps]);

  if (!hasCoordinates) return null;
  if (!appKey) return <p role="alert">카카오 지도 키를 설정해 주세요.</p>;

  return (
    <>
      <Script
        id="kakao-map-sdk"
        src={`https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(appKey)}&autoload=false`}
        onReady={() => {
          const sdk = (window as Window & { kakao?: { maps: KakaoMaps } })
            .kakao?.maps;
          if (!sdk) {
            setError("카카오 지도 SDK를 불러오지 못했어요.");
            return;
          }
          sdk.load(() => setMaps(sdk));
        }}
        onError={() => setError("카카오 지도를 불러오지 못했어요.")}
      />
      {error && <p role="alert">{error}</p>}
      <div ref={containerRef} aria-label={label} className="h-full w-full" />
    </>
  );
}