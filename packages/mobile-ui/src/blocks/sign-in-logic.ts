export type SignInValues = {
  identifier: string;
  password: string;
};

/** Submit is enabled only with both fields filled and not pending. */
export function canSubmitSignIn(values: SignInValues, isPending: boolean): boolean {
  return !isPending && values.identifier.trim().length > 0 && values.password.length > 0;
}
