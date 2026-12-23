#!/usr/bin/env node
/**
 * tracker-sdk 빌드 결과를 public/sdk.js 로 가져온다 (`pnpm sdk:sync`).
 *
 *   TRACKER_SDK_DIR=../../../flab/tracker-sdk pnpm sdk:sync        # 빌드 후 복사
 *   pnpm sdk:sync -- --sdk ../tracker-sdk --no-build                # 이미 빌드된 dist 를 복사
 *
 * 하는 일
 *  1) SDK 저장소의 src/contract.ts 에서 SDK_VERSION · PROTOCOL_VERSION 을 읽는다
 *  2) 서버(src/server/collect/rules.ts)의 PROTOCOL_VERSION 과 다르면 멈춘다 — 서버 검증부터 맞춰야 한다
 *  3) SDK 에서 pnpm build → dist/tracker-sdk.iife.js 에 그 버전 문자열이 들어 있는지 확인
 *  4) 머리말(버전·커밋·프로토콜)을 붙여 public/sdk.js 에 쓴다. 테스트(sdkBundle.test.ts)가 이 머리말을 검사한다
 *  5) contract.ts 도 같은 머리말로 src/server/collect/sdkContract.ts 에 복사한다.
 *     테스트(sdkContract.test.ts)가 SDK 형식과 서버 수집 검증을 타입으로 비교한다
 */
import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

import * as prettier from 'prettier';

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
// 명령 옵션 이름은 '-'.repeat(2) 로 붙인다 (저장소 린트가 '--' 로 시작하는 글자를 CSS 변수로 검사함)
const dashed = (name) => `${'-'.repeat(2)}${name}`;
const flag = (name) => args.includes(dashed(name));
const option = (name) => {
  const index = args.indexOf(dashed(name));
  return index >= 0 ? args[index + 1] : undefined;
};

function fail(message) {
  console.error(`sdk:sync 실패 — ${message}`);
  process.exit(1);
}

const sdkDirInput = option('sdk') ?? process.env.TRACKER_SDK_DIR;
if (!sdkDirInput) {
  fail('SDK 저장소 위치를 알려 주세요: TRACKER_SDK_DIR=<경로> 또는 --sdk <경로>');
}
const sdkDir = resolve(process.cwd(), sdkDirInput);

const pkgPath = resolve(sdkDir, 'package.json');
if (!existsSync(pkgPath)) fail(`${sdkDir} 에 package.json 이 없습니다`);
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
if (pkg.name !== 'tracker-sdk-nemo') fail(`tracker-sdk 저장소가 아닙니다 (name=${pkg.name})`);

const readConst = (source, name) => {
  const match = source.match(new RegExp(`export const ${name} = ['"]?([\\w.-]+)['"]?;`));
  return match?.[1];
};
const contract = readFileSync(resolve(sdkDir, 'src/contract.ts'), 'utf8');
const sdkVersion = readConst(contract, 'SDK_VERSION');
const sdkProtocol = readConst(contract, 'PROTOCOL_VERSION');
const serverProtocol = readConst(
  readFileSync(resolve(appDir, 'src/server/collect/rules.ts'), 'utf8'),
  'PROTOCOL_VERSION'
);
if (!sdkVersion || !sdkProtocol) fail('SDK contract.ts 에서 버전 상수를 못 찾았습니다');
if (!serverProtocol) fail('서버 rules.ts 에서 PROTOCOL_VERSION 을 못 찾았습니다');
if (sdkProtocol !== serverProtocol) {
  fail(
    `프로토콜이 다릅니다 (SDK ${sdkProtocol} · 서버 ${serverProtocol}). ` +
      '서버의 수집 검증(src/server/collect/rules.ts)을 새 contract 에 맞춘 뒤 다시 실행하세요'
  );
}

const git = (...gitArgs) =>
  execFileSync('git', ['-C', sdkDir, ...gitArgs], {encoding: 'utf8'}).trim();
let commit = 'unknown';
try {
  commit = git('rev-parse', 'HEAD').slice(0, 7);
  // -s: 바뀐 파일 목록만 (색 없음 — 터미널이 아니라서)
  if (git('status', '-s', 'src', 'package.json')) {
    commit += '-dirty';
    console.warn('주의: SDK 저장소에 커밋 안 한 변경이 있습니다 (머리말에 -dirty 로 남김)');
  }
} catch {
  console.warn('주의: SDK 커밋을 읽지 못했습니다');
}

if (!flag('no-build')) {
  console.log(`SDK 빌드: ${sdkDir}`);
  execFileSync('pnpm', ['build'], {cwd: sdkDir, stdio: 'inherit'});
}

const bundlePath = resolve(sdkDir, 'dist/tracker-sdk.iife.js');
if (!existsSync(bundlePath)) fail('dist/tracker-sdk.iife.js 가 없습니다 (빌드 확인)');
const bundle = readFileSync(bundlePath, 'utf8');
if (!bundle.includes(`"${sdkVersion}"`)) {
  fail(
    `빌드 결과에 버전 ${sdkVersion} 이 없습니다 — 오래된 dist 일 수 있습니다 (no-build 옵션을 빼고 다시)`
  );
}

const origin = `tracker-sdk-nemo ${sdkVersion} (${commit}) protocol ${sdkProtocol}`;
const howToUpdate = '갱신: pnpm sdk:sync (README 「SDK 갱신」)';

/** 머리말을 붙여 쓴다. 내용이 같으면 건드리지 않는다 */
function writeCopy(file, header, body) {
  const outPath = resolve(appDir, file);
  const next = `${header}\n${body}`;
  if (existsSync(outPath) && readFileSync(outPath, 'utf8') === next) {
    console.log(`변경 없음: ${file} 는 이미 ${sdkVersion} (${commit})`);
    return;
  }
  writeFileSync(outPath, next);
  console.log(`${file} 갱신: ${sdkVersion} (${commit}) · protocol ${sdkProtocol}`);
}

writeCopy(
  'public/sdk.js',
  `/*! ${origin} — tracker 앱이 /sdk.js 로 내려주는 복사본. ${howToUpdate} */`,
  bundle
);
writeCopy(
  'src/server/collect/sdkContract.ts',
  `// ${origin} — SDK 저장소 src/contract.ts 의 복사본. 직접 고치지 말 것. ${howToUpdate}`,
  // 두 저장소의 줄바꿈 규칙이 조금 달라 이 저장소 포맷으로 맞춘다 (내용은 그대로)
  await prettier.format(contract, {
    ...(await prettier.resolveConfig(resolve(appDir, 'package.json'))),
    parser: 'typescript',
  })
);
