import ResetPasswordForm from "./ResetPasswordForm";

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  return <ResetPasswordForm initialToken={Array.isArray(token) ? token[0] ?? "" : token ?? ""} />;
}
