import {AppProviders} from '@nemo0824/ui';
import {render} from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type {ReactElement} from 'react';

/**
 * 화면 테스트용 그리기. 실제 앱처럼 테마·툴팁·토스트·모달 공급자로 감싸고,
 * 사람이 누르고 치는 것처럼 조작하는 user 를 같이 돌려준다
 */
export function renderWithApp(ui: ReactElement) {
  const user = userEvent.setup();
  return {user, ...render(<AppProviders>{ui}</AppProviders>)};
}
