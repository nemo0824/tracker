'use client';

import {Button, CopyButton} from '@nemo0824/ui';
import {CheckIcon, CopyIcon} from 'lucide-react';

/** 값 하나를 복사하는 작은 버튼 (API 키·설치 코드·Slack 설정 등) */
export function CopyField({value, label}: {value: string; label: string}) {
  return (
    <CopyButton value={value}>
      {({copied, copy}) => (
        <Button
          variant="default"
          size="sm"
          leftSection={copied ? <CheckIcon /> : <CopyIcon />}
          onClick={copy}
          aria-label={label}
        >
          {copied ? '복사했습니다' : '복사'}
        </Button>
      )}
    </CopyButton>
  );
}
