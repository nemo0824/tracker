'use client';

import {useId} from 'react';

import {Anchor, Checkbox, Label} from '@nemo0824/ui';
import Link from 'next/link';

export interface PresetOption {
  id: string;
  label: string;
  source: string;
  medium: string;
}

/**
 * 채널(UTM 프리셋) 체크 목록. 새 캠페인 만들기와 「채널 추가」가 같이 쓴다.
 * disabledIds 의 채널은 이미 링크가 있어 고를 수 없다 (「있음」 표시)
 */
export function ChannelPicker({
  presets,
  selected,
  onToggle,
  disabledIds = [],
}: {
  presets: PresetOption[];
  selected: string[];
  onToggle: (id: string, checked: boolean) => void;
  disabledIds?: string[];
}) {
  const ids = useId();

  return (
    <fieldset className="gap-nemo-3 flex flex-col">
      <legend className="text-label-md mb-nemo-2">채널</legend>
      {presets.length === 0 ? (
        <p className="text-body-sm text-text-dimmed">
          채널이 없습니다.{' '}
          <Anchor asChild underline="always">
            <Link href="/settings">설정에서 채널을 추가</Link>
          </Anchor>
          해 주세요.
        </p>
      ) : (
        <ul className="gap-nemo-2 grid sm:grid-cols-2">
          {presets.map((preset) => {
            const id = `${ids}-${preset.id}`;
            const disabled = disabledIds.includes(preset.id);
            return (
              <li
                key={preset.id}
                className="border-border-default gap-nemo-3 px-nemo-4 py-nemo-3 flex items-center rounded-md border"
              >
                <Checkbox
                  id={id}
                  disabled={disabled}
                  checked={disabled || selected.includes(preset.id)}
                  onCheckedChange={(checked) => onToggle(preset.id, checked === true)}
                />
                <Label
                  htmlFor={id}
                  className="flex flex-1 cursor-pointer flex-col items-start gap-0"
                >
                  <span className="text-label-md">
                    {preset.label}
                    {disabled ? <span className="text-text-dimmed"> · 있음</span> : null}
                  </span>
                  <span className="text-label-xs text-text-dimmed font-mono">
                    {preset.source} / {preset.medium}
                  </span>
                </Label>
              </li>
            );
          })}
        </ul>
      )}
    </fieldset>
  );
}
