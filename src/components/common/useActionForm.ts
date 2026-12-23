'use client';

import {useForm} from 'react-hook-form';

import type {DefaultValues, FieldValues, UseFormReturn} from 'react-hook-form';

export const SAVE_FAILED = '저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
export const ACTION_FAILED = '처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';

type ActionFailure = {ok: false; error: string};
type ActionOutcome = {ok: true} | ActionFailure;

/** 서버 액션을 부른다. 연결이 끊겨 예외가 나도 거절과 같은 모양({ok:false, error})으로 돌려준다 */
export async function runAction<Result extends ActionOutcome>(
  action: () => Promise<Result>,
  failMessage: string
): Promise<Result | ActionFailure> {
  try {
    return await action();
  } catch {
    return {ok: false, error: failMessage};
  }
}

/**
 * 서버 액션으로 저장하는 폼의 공통 흐름 (React Hook Form).
 * 보내는 동안 pending, 서버가 거절하면 그 이유를, 연결이 끊기면 failMessage 를 error 로 준다.
 * 값 검증은 서버 액션이 한다 — 화면은 이유를 보여 주기만 한다
 */
export function useActionForm<Values extends FieldValues, Result extends ActionOutcome>({
  defaultValues,
  action,
  onSuccess,
  failMessage = SAVE_FAILED,
}: {
  defaultValues: DefaultValues<Values>;
  action: (values: Values) => Promise<Result>;
  onSuccess: (done: {
    result: Extract<Result, {ok: true}>;
    values: Values;
    form: UseFormReturn<Values>;
  }) => void;
  failMessage?: string;
}) {
  const form = useForm<Values>({defaultValues});

  const onSubmit = form.handleSubmit(async (values) => {
    const result = await runAction(() => action(values), failMessage);
    if (!result.ok) {
      form.setError('root', {message: result.error});
      return;
    }
    onSuccess({result: result as Extract<Result, {ok: true}>, values, form});
  });

  return {
    form,
    onSubmit,
    error: form.formState.errors.root?.message,
    pending: form.formState.isSubmitting,
  };
}
