/**
 * Tailwind 클래스 병합 유틸리티. @nemo0824/ui 의 cn 을 그대로 쓴다 — nemo 토큰(`p-nemo-4` 간격,
 * `text-body-sm` 글자 크기)을 아는 병합 설정이 들어 있어, 기본 tailwind-merge 처럼
 * 글자 크기를 글자색으로 오인해 지우거나 간격 클래스를 덮어쓰지 못하는 일이 없다
 */
export {cn} from '@nemo0824/ui';
