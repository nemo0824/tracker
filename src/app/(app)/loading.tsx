import {Skeleton} from '@nemo0824/ui';

/** 화면 데이터를 불러오는 동안 같은 틀을 유지한다 */
export default function Loading() {
  return (
    <div className="gap-nemo-6 flex flex-col" aria-busy="true" aria-label="불러오는 중">
      <Skeleton className="h-10 w-48" />
      <div className="gap-nemo-4 grid sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({length: 4}, (_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <Skeleton className="h-72" />
    </div>
  );
}
