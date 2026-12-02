-- Harden the merchant redemption RPCs against anonymous execution.
revoke execute on function public.perk_issue_redemption_token(uuid) from public, anon;
revoke execute on function public.perk_merchant_redeem(text) from public, anon;
grant execute on function public.perk_issue_redemption_token(uuid) to authenticated;
grant execute on function public.perk_merchant_redeem(text) to authenticated;

-- The token table is intentionally inaccessible to browser roles; the RPCs
-- access it as their owner after validating the signed-in user and claim.
revoke all on table public.news_perk_tokens from public, anon, authenticated;
drop policy if exists news_perk_tokens_deny_direct_client_access on public.news_perk_tokens;
create policy news_perk_tokens_deny_direct_client_access
  on public.news_perk_tokens for all to anon, authenticated
  using (false) with check (false);
