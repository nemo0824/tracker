'use client';

import {useEffect, useState} from 'react';

import {Button, Loader} from '@nemo0824/ui';
import {DownloadIcon} from 'lucide-react';
import QRCode from 'qrcode';

/**
 * 짧은 링크의 QR. 목적지를 바꿔도 짧은 주소는 그대로라 인쇄한 QR 도 계속 쓸 수 있다.
 * 인식률 때문에 테마와 무관하게 흰 바탕·검은 칸(라이브러리 기본값)으로 그린다
 */
export function QrCode({url, fileName}: {url: string; fileName: string}) {
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    QRCode.toString(url, {type: 'svg', margin: 2, errorCorrectionLevel: 'M'})
      .then((value) => active && setSvg(value))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [url]);

  const download = () => {
    if (!svg) return;
    const href = URL.createObjectURL(new Blob([svg], {type: 'image/svg+xml'}));
    const a = document.createElement('a');
    a.href = href;
    a.download = `${fileName}.svg`;
    a.click();
    URL.revokeObjectURL(href);
  };

  if (failed)
    return <p className="text-body-sm text-text-accent-default">QR 을 만들지 못했습니다.</p>;

  return (
    <div className="gap-nemo-4 flex flex-col items-center">
      {svg ? (
        <div
          role="img"
          aria-label={`${url} QR 코드`}
          className="size-56 [&>svg]:size-full"
          // qrcode 라이브러리가 만든 SVG 문자열 (입력은 우리 짧은 주소뿐)
          dangerouslySetInnerHTML={{__html: svg}}
        />
      ) : (
        <div className="flex size-56 items-center justify-center">
          <Loader />
        </div>
      )}
      <p className="text-label-sm font-mono break-all">{url}</p>
      <Button variant="light" leftSection={<DownloadIcon />} onClick={download} disabled={!svg}>
        SVG 내려받기
      </Button>
    </div>
  );
}
