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
      clubs: {
        Row: { id: string; slug: string; name: string; primary_color: string; secondary_color: string }
        Insert: { id?: string; slug: string; name: string; primary_color: string; secondary_color: string }
        Update: { id?: string; slug?: string; name?: string; primary_color?: string; secondary_color?: string }
        Relationships: []
      }
      leagues: {
        Row: {
          id: string
          name: string
          owner_id: string | null
          invite_code: string
          status: Database['public']['Enums']['league_status']
          created_at: string
        }
        Insert: {
          id?: string
          name: string
          owner_id?: string | null
          invite_code: string
          status?: Database['public']['Enums']['league_status']
          created_at?: string
        }
        Update: {
          id?: string
          name?: string
          owner_id?: string | null
          invite_code?: string
          status?: Database['public']['Enums']['league_status']
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'leagues_owner_id_fkey'
            columns: ['owner_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      teams: {
        Row: {
          id: string
          league_id: string
          manager_id: string | null
          club_id: string | null
          name: string
          is_bot: boolean
          created_at: string
        }
        Insert: {
          id?: string
          league_id: string
          manager_id?: string | null
          club_id?: string | null
          name: string
          is_bot?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          league_id?: string
          manager_id?: string | null
          club_id?: string | null
          name?: string
          is_bot?: boolean
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'teams_league_id_fkey'
            columns: ['league_id']
            isOneToOne: false
            referencedRelation: 'leagues'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'teams_manager_id_fkey'
            columns: ['manager_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'teams_club_id_fkey'
            columns: ['club_id']
            isOneToOne: false
            referencedRelation: 'clubs'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Views: Record<never, never>
    Functions: {
      username_available: { Args: { candidate: string }; Returns: boolean }
      create_league: { Args: { league_name: string; team_name: string }; Returns: string }
      join_league: { Args: { code: string; team_name: string }; Returns: string }
      choose_club: { Args: { target_league: string; target_club: string }; Returns: undefined }
      start_season: { Args: { target_league: string }; Returns: undefined }
      is_league_member: { Args: { target_league: string }; Returns: boolean }
      shares_league: { Args: { other_user: string }; Returns: boolean }
    }
    Enums: {
      league_status: 'lobby' | 'season' | 'finished'
    }
    CompositeTypes: Record<never, never>
  }
}
