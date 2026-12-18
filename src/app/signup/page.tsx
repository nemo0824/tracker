import {redirect} from 'next/navigation';

/** 가입은 구글로만 → 예전 /signup 주소는 로그인 화면으로 보낸다 */
export default function SignupPage() {
  redirect('/login');
}
