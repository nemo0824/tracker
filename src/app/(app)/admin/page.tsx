import {PageHeader} from '@nemo0824/ui';

import {MemberTable} from '@/components/admin/MemberTable';
import {getDb} from '@/db';
import {isSuperAdmin, listMembers} from '@/server/members';
import {requireSuperAdmin} from '@/server/session';

export const metadata = {title: '회원 관리'};

/** 슈퍼어드민 전용. 아니면 requireSuperAdmin 이 404 */
export default async function AdminPage() {
  const admin = await requireSuperAdmin();
  const members = await listMembers(getDb());
  const pending = members.filter((m) => m.status === 'pending').length;

  return (
    <div className="gap-nemo-6 flex flex-col">
      <PageHeader
        title="회원 관리"
        description={
          pending
            ? `승인을 기다리는 회원이 ${pending}명 있습니다. 승인하면 링크를 만들 수 있고 API 키가 열립니다.`
            : '가입한 회원을 승인·정지하고 API 키를 전달합니다.'
        }
      />
      <MemberTable
        members={members.map((m) => ({
          id: m.id,
          name: m.name,
          email: m.email,
          status: m.status,
          createdAt: m.createdAt.toISOString(),
          apiKey: m.apiKey,
          linkCount: m.linkCount,
          isSelf: m.id === admin.id,
          isSuperAdmin: isSuperAdmin(m.email),
        }))}
      />
    </div>
  );
}
