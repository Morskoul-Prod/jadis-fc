import { supabase } from '@/lib/supabase'

export class UsernameTakenError extends Error {}

export async function signUp(email: string, password: string, username: string) {
  const { data: available, error: checkError } = await supabase.rpc('username_available', {
    candidate: username,
  })
  if (checkError) throw checkError
  if (!available) throw new UsernameTakenError()

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { username } },
  })
  if (error) throw error
  return data.session
}

export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw error
  return data.session
}

export async function signOut() {
  const { error } = await supabase.auth.signOut()
  if (error) throw error
}

export async function fetchProfile(userId: string) {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).single()
  if (error) throw error
  return data
}
