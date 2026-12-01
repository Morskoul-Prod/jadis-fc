export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      club_ratings: {
        Row: {
          club_id: string
          computed_stars: number
          player_id: string
          stars: number
          stars_override: number | null
        }
        ComputedFields: never
        Insert: {
          club_id: string
          computed_stars: number
          player_id: string
          stars?: never
          stars_override?: number | null
        }
        Update: {
          club_id?: string
          computed_stars?: number
          player_id?: string
          stars?: never
          stars_override?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "club_ratings_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_ratings_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      club_stints: {
        Row: {
          appearances: number
          club_id: string
          division: string | null
          end_year: number | null
          goals: number
          id: string
          player_id: string
          start_year: number
        }
        ComputedFields: never
        Insert: {
          appearances?: number
          club_id: string
          division?: string | null
          end_year?: number | null
          goals?: number
          id?: string
          player_id: string
          start_year: number
        }
        Update: {
          appearances?: number
          club_id?: string
          division?: string | null
          end_year?: number | null
          goals?: number
          id?: string
          player_id?: string
          start_year?: number
        }
        Relationships: [
          {
            foreignKeyName: "club_stints_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_stints_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
        ]
      }
      clubs: {
        Row: {
          id: string
          name: string
          primary_color: string
          secondary_color: string
          slug: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
          primary_color: string
          secondary_color: string
          slug: string
        }
        Update: {
          id?: string
          name?: string
          primary_color?: string
          secondary_color?: string
          slug?: string
        }
        Relationships: []
      }
      coach_stints: {
        Row: {
          club_id: string
          coach_id: string
          end_year: number | null
          id: string
          start_year: number
        }
        ComputedFields: never
        Insert: {
          club_id: string
          coach_id: string
          end_year?: number | null
          id?: string
          start_year: number
        }
        Update: {
          club_id?: string
          coach_id?: string
          end_year?: number | null
          id?: string
          start_year?: number
        }
        Relationships: [
          {
            foreignKeyName: "coach_stints_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coach_stints_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
        ]
      }
      coaches: {
        Row: {
          birth_date: string
          id: string
          name: string
          photo_author: string | null
          photo_license: string | null
          photo_url: string | null
          preferred_style: Database["public"]["Enums"]["play_style"]
        }
        ComputedFields: never
        Insert: {
          birth_date: string
          id?: string
          name: string
          photo_author?: string | null
          photo_license?: string | null
          photo_url?: string | null
          preferred_style: Database["public"]["Enums"]["play_style"]
        }
        Update: {
          birth_date?: string
          id?: string
          name?: string
          photo_author?: string | null
          photo_license?: string | null
          photo_url?: string | null
          preferred_style?: Database["public"]["Enums"]["play_style"]
        }
        Relationships: []
      }
      leagues: {
        Row: {
          created_at: string
          id: string
          invite_code: string
          name: string
          owner_id: string | null
          status: Database["public"]["Enums"]["league_status"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          invite_code: string
          name: string
          owner_id?: string | null
          status?: Database["public"]["Enums"]["league_status"]
        }
        Update: {
          created_at?: string
          id?: string
          invite_code?: string
          name?: string
          owner_id?: string | null
          status?: Database["public"]["Enums"]["league_status"]
        }
        Relationships: [
          {
            foreignKeyName: "leagues_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      players: {
        Row: {
          best_level: number
          birth_date: string
          career_appearances: number
          career_goals: number
          created_at: string
          id: string
          international_caps: number
          name: string
          photo_author: string | null
          photo_license: string | null
          photo_url: string | null
          position: Database["public"]["Enums"]["player_position"]
          secondary_positions: Database["public"]["Enums"]["player_position"][]
          top_flight_appearances: number
          trait: string | null
        }
        ComputedFields: never
        Insert: {
          best_level: number
          birth_date: string
          career_appearances?: number
          career_goals?: number
          created_at?: string
          id?: string
          international_caps?: number
          name: string
          photo_author?: string | null
          photo_license?: string | null
          photo_url?: string | null
          position: Database["public"]["Enums"]["player_position"]
          secondary_positions?: Database["public"]["Enums"]["player_position"][]
          top_flight_appearances?: number
          trait?: string | null
        }
        Update: {
          best_level?: number
          birth_date?: string
          career_appearances?: number
          career_goals?: number
          created_at?: string
          id?: string
          international_caps?: number
          name?: string
          photo_author?: string | null
          photo_license?: string | null
          photo_url?: string | null
          position?: Database["public"]["Enums"]["player_position"]
          secondary_positions?: Database["public"]["Enums"]["player_position"][]
          top_flight_appearances?: number
          trait?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          id: string
          username: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          username: string
        }
        Update: {
          created_at?: string
          id?: string
          username?: string
        }
        Relationships: []
      }
      teams: {
        Row: {
          club_id: string | null
          created_at: string
          id: string
          is_bot: boolean
          league_id: string
          manager_id: string | null
          name: string
        }
        ComputedFields: never
        Insert: {
          club_id?: string | null
          created_at?: string
          id?: string
          is_bot?: boolean
          league_id: string
          manager_id?: string | null
          name: string
        }
        Update: {
          club_id?: string | null
          created_at?: string
          id?: string
          is_bot?: boolean
          league_id?: string
          manager_id?: string | null
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "teams_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teams_league_id_fkey"
            columns: ["league_id"]
            isOneToOne: false
            referencedRelation: "leagues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teams_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      choose_club: {
        Args: { target_club: string; target_league: string }
        Returns: undefined
      }
      create_league: {
        Args: { league_name: string; team_name: string }
        Returns: string
      }
      generate_invite_code: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      import_club: { Args: { club_slug: string; players: Json }; Returns: Json }
      is_league_member: { Args: { target_league: string }; Returns: boolean }
      join_league: {
        Args: { code: string; team_name: string }
        Returns: string
      }
      shares_league: { Args: { other_user: string }; Returns: boolean }
      start_season: { Args: { target_league: string }; Returns: undefined }
      username_available: { Args: { candidate: string }; Returns: boolean }
    }
    Enums: {
      league_status: "lobby" | "season" | "finished"
      play_style: "pressing" | "possession" | "low_block" | "counter"
      player_position: "GB" | "DD" | "DC" | "DG" | "MIL" | "AIL" | "BU"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      league_status: ["lobby", "season", "finished"],
      play_style: ["pressing", "possession", "low_block", "counter"],
      player_position: ["GB", "DD", "DC", "DG", "MIL", "AIL", "BU"],
    },
  },
} as const
