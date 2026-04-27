import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  const formData = await req.formData();
  const image = formData.get('image') as File | null;
  if (!image) return NextResponse.json({ error: 'image required' }, { status: 400 });

  const buffer = Buffer.from(await image.arrayBuffer());
  const base64 = buffer.toString('base64');

  if (process.env.GOOGLE_VISION_API_KEY) {
    try {
      const res = await fetch(
        `https://vision.googleapis.com/v1/images:annotate?key=${process.env.GOOGLE_VISION_API_KEY}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requests: [{
              image: { content: base64 },
              features: [{ type: 'DOCUMENT_TEXT_DETECTION' }],
              imageContext: { languageHints: ['ja'] },
            }],
          }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        const text = data.responses?.[0]?.fullTextAnnotation?.text ?? '';
        if (text) return NextResponse.json({ text, source: 'google-vision' });
      }
    } catch {}
  }

  // Tesseract fallback
  try {
    const { createWorker } = await import('tesseract.js');
    const worker = await createWorker('jpn');
    const { data } = await worker.recognize(buffer);
    await worker.terminate();
    return NextResponse.json({ text: data.text, source: 'tesseract' });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
