// Version écrite à la main, remplacée ensuite par `npm run db:types`.
export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: { id: string; username: string; created_at: string }
        Insert: { id: string; username: string; created_at?: string }
        Update: { id?: string; username?: string; created_at?: string }
        Relationships: []
      }
    }
    Views: Record<never, never>
    Functions: {
      username_available: { Args: { candidate: string }; Returns: boolean }
    }
    Enums: Record<never, never>
    CompositeTypes: Record<never, never>
  }
}
