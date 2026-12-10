begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'harmony-quiz-answer-art', 'harmony-quiz-answer-art', false, 5000000,
  array['image/png', 'image/jpeg', 'image/webp']
);

create function public.harmony_quiz_reveal_with_image(p_day date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  published jsonb;
  image_key text;
begin
  if p_day is null then return null; end if;
  -- Reuse the existing date authorization and answer view counter exactly once.
  published := to_jsonb(public.harmony_quiz_current(true, p_day));
  if published is null or published ->> 'date' is distinct from p_day::text then
    return null;
  end if;
  select entry ->> 'answerArt' into image_key
  from public.harmony_quiz q
  cross join lateral jsonb_array_elements(q.config::jsonb -> 'entries') as entry
  where q.id = 1 and entry ->> 'date' = p_day::text;

  if image_key ~ '^[0-9a-f-]{36}\.(png|jpg|webp)$' then
    return published || jsonb_build_object('answerArt', image_key);
  end if;
  return published - 'answerArt';
end;
$$;

create function public.harmony_quiz_answer_art_is_published(p_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.harmony_quiz q
    cross join lateral jsonb_array_elements(q.config::jsonb -> 'entries') as entry
    where q.id = 1
      and p_key ~ '^[0-9a-f-]{36}\.(png|jpg|webp)$'
      and entry ->> 'answerArt' = p_key
      and to_jsonb(public.harmony_quiz_current(false, (entry ->> 'date')::date)) ->> 'date' = entry ->> 'date'
  );
$$;

revoke all on function public.harmony_quiz_reveal_with_image(date) from public;
revoke all on function public.harmony_quiz_answer_art_is_published(text) from public;
grant execute on function public.harmony_quiz_reveal_with_image(date) to anon, authenticated;
grant execute on function public.harmony_quiz_answer_art_is_published(text) to anon, authenticated;

create policy "quiz answer artwork admin upload"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'harmony-quiz-answer-art'
  and name ~ '^[0-9a-f-]{36}\.(png|jpg|webp)$'
  and (select auth.jwt() -> 'app_metadata' -> 'harmony_admin') = 'true'::jsonb
);

create policy "quiz answer artwork authorized download"
on storage.objects for select to anon, authenticated
using (
  bucket_id = 'harmony-quiz-answer-art'
  and storage.allow_only_operation('storage.object.get_authenticated')
  and (
    (select auth.jwt() -> 'app_metadata' -> 'harmony_admin') = 'true'::jsonb
    or public.harmony_quiz_answer_art_is_published(name)
  )
);

commit;
