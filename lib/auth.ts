import { createClient } from "@/lib/supabase/server";
import { NextRequest, NextResponse } from "next/server";

export type Role = "admin" | "manager" | "viewer";

const roleHierarchy: Record<Role, number> = {
  admin: 3,
  manager: 2,
  viewer: 1,
};

export function hasRole(userRole: Role, requiredRole: Role): boolean {
  return roleHierarchy[userRole] >= roleHierarchy[requiredRole];
}

type AuthenticatedHandler = (
  request: NextRequest,
  context: {
    user: { id: string; email: string };
    profile: { id: string; full_name: string; avatar_url: string; role: Role };
    supabase: Awaited<ReturnType<typeof createClient>>;
    params?: Record<string, string>;
  }
) => Promise<NextResponse>;

export function withAuth(handler: AuthenticatedHandler, requiredRole: Role = "viewer") {
  return async (request: NextRequest, context?: { params?: Promise<Record<string, string>> }) => {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .single();

    if (profileError || !profile) {
      return NextResponse.json({ error: "Profile not found" }, { status: 401 });
    }

    if (!hasRole(profile.role as Role, requiredRole)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const resolvedParams = context?.params ? await context.params : undefined;

    return handler(request, {
      user: { id: user.id, email: user.email! },
      profile: profile as { id: string; full_name: string; avatar_url: string; role: Role },
      supabase,
      params: resolvedParams,
    });
  };
}
