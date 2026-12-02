// Accès aux données des traitements serveur : uniquement des appels de fonctions SQL (RPC).
// Le client Supabase (clé de service) et l'adaptateur PGlite des tests respectent cette forme.
export type RpcResult = { data: unknown; error: { message: string } | null }
export type Rpc = { rpc(name: string, args?: Record<string, unknown>): PromiseLike<RpcResult> }

export async function call<T = unknown>(client: Rpc, name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await client.rpc(name, args)
  if (error) throw new Error(`${name} : ${error.message}`)
  return data as T
}
