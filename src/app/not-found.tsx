import {Button, EmptyState} from '@nemo0824/ui';
import {SearchXIcon} from 'lucide-react';
import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <EmptyState
        icon={<SearchXIcon />}
        title="페이지를 찾을 수 없습니다"
        titleAs="h1"
        description="주소가 바뀌었거나 없는 페이지입니다."
        action={
          <Button asChild>
            <Link href="/">홈으로 돌아가기</Link>
          </Button>
        }
      />
    </main>
  );
}
