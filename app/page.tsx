'use client';
import dynamic from 'next/dynamic';

const Yomu = dynamic(() => import('@/components/Yomu'), { ssr: false });

export default function Home() {
  return <Yomu />;
}
