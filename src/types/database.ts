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
      acquired_legends: {
        Row: {
          acquired_at: string
          club_id: string
          player_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          acquired_at?: string
          club_id: string
          player_id: string
          user_id: string
        }
        Update: {
          acquired_at?: string
          club_id?: string
          player_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "acquired_legends_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "acquired_legends_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "acquired_legends_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      album_entries: {
        Row: {
          club_id: string
          first_seen_at: string
          player_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          first_seen_at?: string
          player_id: string
          user_id: string
        }
        Update: {
          club_id?: string
          first_seen_at?: string
          player_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "album_entries_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "album_entries_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "album_entries_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      club_logos: {
        Row: {
          author: string | null
          club_id: string
          id: string
          is_current: boolean
          is_free: boolean
          label: string
          license: string | null
          path: string
          source_url: string
          year_from: number | null
          year_to: number | null
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          club_id: string
          id?: string
          is_current?: boolean
          is_free?: boolean
          label: string
          license?: string | null
          path: string
          source_url: string
          year_from?: number | null
          year_to?: number | null
        }
        Update: {
          author?: string | null
          club_id?: string
          id?: string
          is_current?: boolean
          is_free?: boolean
          label?: string
          license?: string | null
          path?: string
          source_url?: string
          year_from?: number | null
          year_to?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "club_logos_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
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
          playable: boolean
          primary_color: string
          secondary_color: string
          slug: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
          playable?: boolean
          primary_color: string
          secondary_color: string
          slug: string
        }
        Update: {
          id?: string
          name?: string
          playable?: boolean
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
      honours: {
        Row: {
          club_id: string
          created_at: string
          id: string
          kind: string
          league_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          club_id: string
          created_at?: string
          id?: string
          kind?: string
          league_id: string
          user_id: string
        }
        Update: {
          club_id?: string
          created_at?: string
          id?: string
          kind?: string
          league_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "honours_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "honours_league_id_fkey"
            columns: ["league_id"]
            isOneToOne: false
            referencedRelation: "leagues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "honours_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      leagues: {
        Row: {
          created_at: string
          id: string
          invite_code: string
          name: string
          owner_id: string | null
          status: Database["public"]["Enums"]["league_status"]
          test_mode: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          invite_code: string
          name: string
          owner_id?: string | null
          status?: Database["public"]["Enums"]["league_status"]
          test_mode?: boolean
        }
        Update: {
          created_at?: string
          id?: string
          invite_code?: string
          name?: string
          owner_id?: string | null
          status?: Database["public"]["Enums"]["league_status"]
          test_mode?: boolean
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
      lineups: {
        Row: {
          formation: string
          is_random: boolean
          starters: string[]
          style: Database["public"]["Enums"]["play_style"]
          substitutions: NonNullable<Json>
          team_id: string
          updated_at: string
          week_id: string
        }
        ComputedFields: never
        Insert: {
          formation: string
          is_random?: boolean
          starters: string[]
          style: Database["public"]["Enums"]["play_style"]
          substitutions?: NonNullable<Json>
          team_id: string
          updated_at?: string
          week_id: string
        }
        Update: {
          formation?: string
          is_random?: boolean
          starters?: string[]
          style?: Database["public"]["Enums"]["play_style"]
          substitutions?: NonNullable<Json>
          team_id?: string
          updated_at?: string
          week_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lineups_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lineups_week_id_fkey"
            columns: ["week_id"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["id"]
          },
        ]
      }
      match_player_stats: {
        Row: {
          assists: number
          blocks: number
          clean_sheet: boolean
          clearances: number
          goals: number
          goals_conceded: number
          interceptions: number
          key_passes: number
          league_id: string
          man_of_the_match: boolean
          match_id: string
          minutes: number
          player_id: string
          player_name: string
          rating: number
          saves: number
          shots: number
          slot: Database["public"]["Enums"]["player_position"]
          starter: boolean
          tackles: number
          team_id: string
        }
        ComputedFields: never
        Insert: {
          assists?: number
          blocks?: number
          clean_sheet?: boolean
          clearances?: number
          goals?: number
          goals_conceded?: number
          interceptions?: number
          key_passes?: number
          league_id: string
          man_of_the_match?: boolean
          match_id: string
          minutes: number
          player_id: string
          player_name: string
          rating: number
          saves?: number
          shots?: number
          slot: Database["public"]["Enums"]["player_position"]
          starter: boolean
          tackles?: number
          team_id: string
        }
        Update: {
          assists?: number
          blocks?: number
          clean_sheet?: boolean
          clearances?: number
          goals?: number
          goals_conceded?: number
          interceptions?: number
          key_passes?: number
          league_id?: string
          man_of_the_match?: boolean
          match_id?: string
          minutes?: number
          player_id?: string
          player_name?: string
          rating?: number
          saves?: number
          shots?: number
          slot?: Database["public"]["Enums"]["player_position"]
          starter?: boolean
          tackles?: number
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_player_stats_league_id_fkey"
            columns: ["league_id"]
            isOneToOne: false
            referencedRelation: "leagues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_player_stats_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_player_stats_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_player_stats_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      matches: {
        Row: {
          away_goals: number | null
          away_team_id: string
          commentary: Json | null
          events: Json | null
          home_goals: number | null
          home_team_id: string
          id: string
          league_id: string
          played_at: string | null
          seed: number | null
          stats: Json | null
          week_id: string
        }
        ComputedFields: never
        Insert: {
          away_goals?: number | null
          away_team_id: string
          commentary?: Json | null
          events?: Json | null
          home_goals?: number | null
          home_team_id: string
          id?: string
          league_id: string
          played_at?: string | null
          seed?: number | null
          stats?: Json | null
          week_id: string
        }
        Update: {
          away_goals?: number | null
          away_team_id?: string
          commentary?: Json | null
          events?: Json | null
          home_goals?: number | null
          home_team_id?: string
          id?: string
          league_id?: string
          played_at?: string | null
          seed?: number | null
          stats?: Json | null
          week_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "matches_away_team_id_fkey"
            columns: ["away_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_home_team_id_fkey"
            columns: ["home_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_league_id_fkey"
            columns: ["league_id"]
            isOneToOne: false
            referencedRelation: "leagues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "matches_week_id_fkey"
            columns: ["week_id"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["id"]
          },
        ]
      }
      objective_progress: {
        Row: {
          completed_at: string | null
          key: string
          line: Database["public"]["Enums"]["line_type"]
          progress: number
          target: number
          team_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          key: string
          line: Database["public"]["Enums"]["line_type"]
          progress?: number
          target: number
          team_id: string
        }
        Update: {
          completed_at?: string | null
          key?: string
          line?: Database["public"]["Enums"]["line_type"]
          progress?: number
          target?: number
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "objective_progress_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      player_form: {
        Row: {
          player_id: string
          streak: number
          team_id: string
        }
        ComputedFields: never
        Insert: {
          player_id: string
          streak: number
          team_id: string
        }
        Update: {
          player_id?: string
          streak?: number
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_form_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_form_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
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
      protections: {
        Row: {
          line: Database["public"]["Enums"]["line_type"]
          player_id: string
          team_id: string
          week_id: string
        }
        ComputedFields: never
        Insert: {
          line: Database["public"]["Enums"]["line_type"]
          player_id: string
          team_id: string
          week_id: string
        }
        Update: {
          line?: Database["public"]["Enums"]["line_type"]
          player_id?: string
          team_id?: string
          week_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "protections_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "protections_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "protections_week_id_fkey"
            columns: ["week_id"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_daily: {
        Row: {
          answered_at: string | null
          choice: number | null
          correct: boolean | null
          day: string
          delta: number
          id: string
          question_id: string
          shown_at: string | null
          team_id: string
          week_id: string | null
        }
        ComputedFields: never
        Insert: {
          answered_at?: string | null
          choice?: number | null
          correct?: boolean | null
          day: string
          delta?: number
          id?: string
          question_id: string
          shown_at?: string | null
          team_id: string
          week_id?: string | null
        }
        Update: {
          answered_at?: string | null
          choice?: number | null
          correct?: boolean | null
          day?: string
          delta?: number
          id?: string
          question_id?: string
          shown_at?: string | null
          team_id?: string
          week_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quiz_daily_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "quiz_questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_daily_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_daily_week_id_fkey"
            columns: ["week_id"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_questions: {
        Row: {
          choices: NonNullable<Json>
          club_id: string
          correct_index: number
          id: string
          key: string
          question: string
          source: string
        }
        ComputedFields: never
        Insert: {
          choices: NonNullable<Json>
          club_id: string
          correct_index: number
          id?: string
          key: string
          question: string
          source?: string
        }
        Update: {
          choices?: NonNullable<Json>
          club_id?: string
          correct_index?: number
          id?: string
          key?: string
          question?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "quiz_questions_club_id_fkey"
            columns: ["club_id"]
            isOneToOne: false
            referencedRelation: "clubs"
            referencedColumns: ["id"]
          },
        ]
      }
      squad_cards: {
        Row: {
          consecutive_weeks: number
          id: string
          is_protected: boolean
          player_id: string
          team_id: string
          week_id: string
        }
        ComputedFields: never
        Insert: {
          consecutive_weeks?: number
          id?: string
          is_protected?: boolean
          player_id: string
          team_id: string
          week_id: string
        }
        Update: {
          consecutive_weeks?: number
          id?: string
          is_protected?: boolean
          player_id?: string
          team_id?: string
          week_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "squad_cards_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "squad_cards_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "squad_cards_week_id_fkey"
            columns: ["week_id"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["id"]
          },
        ]
      }
      team_weeks: {
        Row: {
          pack_opened_at: string | null
          profile: string
          team_id: string
          week_id: string
        }
        ComputedFields: never
        Insert: {
          pack_opened_at?: string | null
          profile: string
          team_id: string
          week_id: string
        }
        Update: {
          pack_opened_at?: string | null
          profile?: string
          team_id?: string
          week_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_weeks_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_weeks_week_id_fkey"
            columns: ["week_id"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          club_id: string | null
          created_at: string
          id: string
          is_bot: boolean
          league_id: string
          logo_id: string | null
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
          logo_id?: string | null
          manager_id?: string | null
          name: string
        }
        Update: {
          club_id?: string | null
          created_at?: string
          id?: string
          is_bot?: boolean
          league_id?: string
          logo_id?: string | null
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
            foreignKeyName: "teams_logo_id_fkey"
            columns: ["logo_id"]
            isOneToOne: false
            referencedRelation: "club_logos"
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
      training_levels: {
        Row: {
          axis: Database["public"]["Enums"]["training_axis"]
          level: number
          team_id: string
        }
        ComputedFields: never
        Insert: {
          axis: Database["public"]["Enums"]["training_axis"]
          level?: number
          team_id: string
        }
        Update: {
          axis?: Database["public"]["Enums"]["training_axis"]
          level?: number
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_levels_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      trainings: {
        Row: {
          axis: Database["public"]["Enums"]["training_axis"]
          chosen_at: string
          team_id: string
          week_id: string
        }
        ComputedFields: never
        Insert: {
          axis: Database["public"]["Enums"]["training_axis"]
          chosen_at?: string
          team_id: string
          week_id: string
        }
        Update: {
          axis?: Database["public"]["Enums"]["training_axis"]
          chosen_at?: string
          team_id?: string
          week_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trainings_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trainings_week_id_fkey"
            columns: ["week_id"]
            isOneToOne: false
            referencedRelation: "weeks"
            referencedColumns: ["id"]
          },
        ]
      }
      weeks: {
        Row: {
          draw_at: string
          drawn_at: string | null
          id: string
          league_id: string
          match_at: string
          number: number
          played_at: string | null
          seed: number | null
          star_total: number | null
        }
        ComputedFields: never
        Insert: {
          draw_at: string
          drawn_at?: string | null
          id?: string
          league_id: string
          match_at: string
          number: number
          played_at?: string | null
          seed?: number | null
          star_total?: number | null
        }
        Update: {
          draw_at?: string
          drawn_at?: string | null
          id?: string
          league_id?: string
          match_at?: string
          number?: number
          played_at?: string | null
          seed?: number | null
          star_total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "weeks_league_id_fkey"
            columns: ["league_id"]
            isOneToOne: false
            referencedRelation: "leagues"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      advance_league: { Args: { target_league: string }; Returns: string }
      apply_draw: {
        Args: { payload: Json; target_week: string }
        Returns: boolean
      }
      apply_results: {
        Args: { payload: Json; target_week: string }
        Returns: boolean
      }
      can_see_week_team: {
        Args: { target_team: string; target_week: string }
        Returns: boolean
      }
      choose_club: {
        Args: { target_club: string; target_league: string }
        Returns: undefined
      }
      choose_logo: {
        Args: { target_league: string; target_logo: string }
        Returns: undefined
      }
      clear_protection: {
        Args: {
          target_league: string
          target_line: Database["public"]["Enums"]["line_type"]
        }
        Returns: undefined
      }
      create_league: {
        Args: { league_name: string; team_name: string }
        Returns: string
      }
      create_weeks: { Args: { target_league: string }; Returns: undefined }
      current_week: {
        Args: { target_league: string }
        Returns: {
          draw_at: string
          drawn_at: string | null
          id: string
          league_id: string
          match_at: string
          number: number
          played_at: string | null
          seed: number | null
          star_total: number | null
        }
        SetofOptions: {
          from: "*"
          to: "weeks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      draw_inputs: { Args: { target_week: string }; Returns: Json }
      due_draws: {
        Args: { at?: string }
        Returns: {
          league_id: string
          number: number
          week_id: string
        }[]
      }
      due_matches: {
        Args: { at?: string }
        Returns: {
          league_id: string
          number: number
          week_id: string
        }[]
      }
      generate_invite_code: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_standings: {
        Args: { target_league: string }
        Returns: {
          club_id: string
          drawn: number
          goals_against: number
          goals_for: number
          is_bot: boolean
          lost: number
          name: string
          played: number
          points: number
          rank: number
          team_id: string
          won: number
        }[]
      }
      import_club: { Args: { club_slug: string; players: Json }; Returns: Json }
      import_quiz: {
        Args: { club_slug: string; questions: Json }
        Returns: number
      }
      is_league_member: { Args: { target_league: string }; Returns: boolean }
      is_recallable_legend: {
        Args: {
          target_club: string
          target_player: string
          target_user: string
        }
        Returns: boolean
      }
      is_team_manager: { Args: { target_team: string }; Returns: boolean }
      join_league: {
        Args: { code: string; team_name: string }
        Returns: string
      }
      league_player_stats: {
        Args: { target_league: string }
        Returns: {
          assists: number
          average_rating: number
          best_rating: number
          blocks: number
          clean_sheets: number
          clearances: number
          goals: number
          goals_conceded: number
          interceptions: number
          key_passes: number
          mans_of_the_match: number
          matches: number
          minutes: number
          player_id: string
          player_name: string
          saves: number
          shots: number
          slot: Database["public"]["Enums"]["player_position"]
          starts: number
          tackles: number
          team_id: string
        }[]
      }
      league_standings: {
        Args: { target_league: string }
        Returns: {
          drawn: number
          goals_against: number
          goals_for: number
          lost: number
          played: number
          points: number
          rank: number
          team_id: string
          won: number
        }[]
      }
      line_of: {
        Args: { pos: Database["public"]["Enums"]["player_position"] }
        Returns: Database["public"]["Enums"]["line_type"]
      }
      match_inputs: { Args: { target_week: string }; Returns: Json }
      my_acquired_legends: { Args: { target_league: string }; Returns: Json }
      my_album: { Args: Record<PropertyKey, never>; Returns: Json }
      my_mystery: { Args: { target_league: string }; Returns: Json }
      my_squad: {
        Args: { target_league: string; target_number?: number }
        Returns: Json
      }
      next_match_week: { Args: { target_league: string }; Returns: string }
      open_mystery_card: {
        Args: { target_league: string; target_player: string }
        Returns: Json
      }
      open_pack: {
        Args: { target_league: string; target_week: string }
        Returns: undefined
      }
      quiz_answer: {
        Args: { target_choice: number; target_league: string }
        Returns: Json
      }
      quiz_payload: {
        Args: {
          daily: Omit<
            Database["public"]["Tables"]["quiz_daily"]["Row"],
            Database["public"]["Tables"]["quiz_daily"]["ComputedFields"]
          >
          target_league: string
        }
        Returns: Json
      }
      quiz_start: { Args: { target_league: string }; Returns: Json }
      quiz_today: { Args: { target_league: string }; Returns: Json }
      save_lineup: {
        Args: {
          target_formation: string
          target_league: string
          target_starters: string[]
          target_style: Database["public"]["Enums"]["play_style"]
          target_substitutions?: Json
        }
        Returns: undefined
      }
      schedule_tick: { Args: { project_url: string }; Returns: string }
      set_club_playable: {
        Args: { club_slug: string; value: boolean }
        Returns: undefined
      }
      set_protection: {
        Args: { target_league: string; target_player: string }
        Returns: undefined
      }
      set_test_mode: {
        Args: { enabled: boolean; target_league: string }
        Returns: undefined
      }
      set_training: {
        Args: {
          target_axis: Database["public"]["Enums"]["training_axis"]
          target_league: string
        }
        Returns: undefined
      }
      shares_league: { Args: { other_user: string }; Returns: boolean }
      start_season: { Args: { target_league: string }; Returns: undefined }
      username_available: { Args: { candidate: string }; Returns: boolean }
      verify_cron_secret: { Args: { candidate: string }; Returns: boolean }
    }
    Enums: {
      league_status: "lobby" | "season" | "finished"
      line_type: "goal" | "defence" | "midfield" | "attack"
      play_style: "pressing" | "possession" | "low_block" | "counter"
      player_position: "GB" | "DD" | "DC" | "DG" | "MIL" | "AIL" | "BU"
      training_axis: "defence" | "midfield" | "attack" | "fitness"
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
      line_type: ["goal", "defence", "midfield", "attack"],
      play_style: ["pressing", "possession", "low_block", "counter"],
      player_position: ["GB", "DD", "DC", "DG", "MIL", "AIL", "BU"],
      training_axis: ["defence", "midfield", "attack", "fitness"],
    },
  },
} as const
