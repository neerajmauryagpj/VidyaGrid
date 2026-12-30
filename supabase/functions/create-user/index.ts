import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // Verify caller identity and permissions via their own JWT (never trust client role claims!)
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: userData, error: userErr } = await callerClient.auth.getUser();
    if (userErr || !userData.user) {
      return new Response(JSON.stringify({ error: 'Unauthorized caller' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: canManage, error: permErr } = await callerClient.rpc('has_permission', {
      p_code: 'users.manage',
    });
    if (permErr || !canManage) {
      return new Response(JSON.stringify({ error: 'Forbidden: users.manage required' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: isCallerSuperAdmin } = await callerClient.rpc('is_super_admin');
    const { data: callerSchoolId } = await callerClient.rpc('current_school_id');
    const { data: callerProfileId } = await callerClient.rpc('current_profile_id');

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const body = await req.json();
    const action = (body.action ?? 'create') as 'create' | 'update' | 'delete';

    // -------------------------------------------------------------------------
    // UPDATE existing user (profile details, email, active flag, optional password/role)
    // -------------------------------------------------------------------------
    if (action === 'update') {
      const { profile_id, full_name, email, phone, is_active, password, role } = body as {
        profile_id: string;
        full_name?: string;
        email?: string;
        phone?: string | null;
        is_active?: boolean;
        password?: string;
        role?: string;
      };
      if (!profile_id) {
        return new Response(JSON.stringify({ error: 'profile_id is required' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: targetProf } = await adminClient
        .from('profiles')
        .select('id, auth_user_id, email, school_id')
        .eq('id', profile_id)
        .maybeSingle();

      if (!targetProf) {
        return new Response(JSON.stringify({ error: 'User profile not found' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (targetProf.school_id && targetProf.school_id !== callerSchoolId && !isCallerSuperAdmin) {
        return new Response(JSON.stringify({ error: 'Forbidden: cross-school edit blocked' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (role === 'super_admin' && !isCallerSuperAdmin) {
        return new Response(JSON.stringify({ error: 'Forbidden: only Super Admin may assign super_admin role' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
      const currentEmail = (targetProf.email ?? '').trim().toLowerCase();
      const emailChanged = Boolean(normalizedEmail && normalizedEmail !== currentEmail);

      if (emailChanged && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        return new Response(JSON.stringify({ error: 'Please provide a valid email address.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const profilePatch: Record<string, unknown> = {};
      if (typeof full_name === 'string' && full_name.trim()) profilePatch.full_name = full_name.trim();
      if (emailChanged) profilePatch.email = normalizedEmail;
      if (phone !== undefined) profilePatch.phone = phone ? phone.trim() : null;
      if (typeof is_active === 'boolean') {
        if (profile_id === callerProfileId && is_active === false) {
          return new Response(JSON.stringify({ error: 'You cannot deactivate your own account.' }), {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
        profilePatch.is_active = is_active;
      }

      // Update auth.users first so email uniqueness/validity is enforced before syncing profiles
      const authPatch: Record<string, unknown> = {};
      if (emailChanged) {
        authPatch.email = normalizedEmail;
        authPatch.email_confirm = true;
      }
      if (password && password.length >= 8) {
        authPatch.password = password;
      }

      if (Object.keys(authPatch).length > 0) {
        const { error: authUpdErr } = await adminClient.auth.admin.updateUserById(
          targetProf.auth_user_id,
          authPatch
        );
        if (authUpdErr) {
          return new Response(JSON.stringify({ error: authUpdErr.message }), {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
      }

      if (Object.keys(profilePatch).length > 0) {
        const { error: updErr } = await adminClient.from('profiles').update(profilePatch).eq('id', profile_id);
        if (updErr) {
          return new Response(JSON.stringify({ error: updErr.message }), {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
      }

      if (role) {
        const { data: roleRow } = await adminClient.from('roles').select('id').eq('name', role).maybeSingle();
        if (!roleRow) {
          return new Response(JSON.stringify({ error: `Role not found: ${role}` }), {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
        const { error: roleErr } = await adminClient
          .from('user_roles')
          .upsert({ user_id: profile_id, role_id: roleRow.id }, { onConflict: 'user_id' });
        if (roleErr) {
          return new Response(JSON.stringify({ error: roleErr.message }), {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
      }

      await callerClient.rpc('write_audit_log', {
        p_action: 'user.updated',
        p_entity: 'profiles',
        p_entity_id: profile_id,
        p_metadata: {
          fields: Object.keys(profilePatch),
          role: role ?? null,
          password_changed: Boolean(password),
          email_changed: emailChanged,
          previous_email: emailChanged ? targetProf.email : undefined,
        },
      });

      return new Response(JSON.stringify({ updated: true, profile_id, email_changed: emailChanged }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // -------------------------------------------------------------------------
    // DELETE user (safe self-delete & super_admin protection + fallback deactivate)
    // -------------------------------------------------------------------------
    if (action === 'delete') {
      const { profile_id } = body as { profile_id: string };
      if (!profile_id) {
        return new Response(JSON.stringify({ error: 'profile_id is required' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (profile_id === callerProfileId) {
        return new Response(JSON.stringify({ error: 'You cannot delete your own account.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: targetProf } = await adminClient
        .from('profiles')
        .select('id, auth_user_id, email, school_id')
        .eq('id', profile_id)
        .maybeSingle();

      if (!targetProf) {
        return new Response(JSON.stringify({ error: 'User profile not found' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (targetProf.school_id && targetProf.school_id !== callerSchoolId && !isCallerSuperAdmin) {
        return new Response(JSON.stringify({ error: 'Forbidden: cross-school delete blocked' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: targetRole } = await adminClient
        .from('user_roles')
        .select('roles(name)')
        .eq('user_id', profile_id)
        .maybeSingle();

      const targetRoleName = (targetRole as { roles?: { name?: string } | null } | null)?.roles?.name;
      if (targetRoleName === 'super_admin' && !isCallerSuperAdmin) {
        return new Response(JSON.stringify({ error: 'Forbidden: only Super Admin may delete a Super Admin.' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { error: delErr } = await adminClient.auth.admin.deleteUser(targetProf.auth_user_id);
      if (delErr) {
        // Fallback if historical records reference this profile: deactivate safely
        await adminClient.from('profiles').update({ is_active: false }).eq('id', profile_id);
        await callerClient.rpc('write_audit_log', {
          p_action: 'user.deactivated',
          p_entity: 'profiles',
          p_entity_id: profile_id,
          p_metadata: { email: targetProf.email, reason: delErr.message },
        });
        return new Response(
          JSON.stringify({ deleted: false, deactivated: true, message: 'User had linked history, so the account was deactivated instead.' }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      await callerClient.rpc('write_audit_log', {
        p_action: 'user.deleted',
        p_entity: 'profiles',
        p_entity_id: profile_id,
        p_metadata: { email: targetProf.email },
      });

      return new Response(JSON.stringify({ deleted: true, deactivated: false, profile_id }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // -------------------------------------------------------------------------
    // CREATE new user (default)
    // -------------------------------------------------------------------------
    const { email, password, full_name, phone, roles, role } = body as {
      email: string;
      password?: string;
      full_name: string;
      phone?: string;
      roles?: string[];
      role?: string;
    };

    const resolvedRoles = role ? [role] : Array.isArray(roles) ? roles : [];
    if (!email || !full_name || resolvedRoles.length !== 1) {
      return new Response(
        JSON.stringify({ error: 'email, full_name, and exactly one role are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const targetRole = resolvedRoles[0];
    if (targetRole === 'super_admin' && !isCallerSuperAdmin) {
      return new Response(
        JSON.stringify({ error: 'Forbidden: only Super Admin may assign super_admin role' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { data: created, error: createErr } = password
      ? await adminClient.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          phone,
          user_metadata: { full_name },
        })
      : await adminClient.auth.admin.inviteUserByEmail(email, {
          data: { full_name },
        });

    if (createErr || !created.user) {
      return new Response(JSON.stringify({ error: createErr?.message ?? 'User creation failed' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Ensure profile exists and belongs to caller's school
    const { data: profile, error: profErr } = await adminClient
      .from('profiles')
      .upsert(
        {
          auth_user_id: created.user.id,
          school_id: callerSchoolId,
          full_name,
          email,
          phone: phone ?? null,
        },
        { onConflict: 'auth_user_id' }
      )
      .select('id')
      .single();

    if (profErr || !profile) {
      return new Response(JSON.stringify({ error: profErr?.message ?? 'Profile sync failed' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: roleRows, error: roleFetchErr } = await adminClient
      .from('roles')
      .select('id, name')
      .eq('name', targetRole)
      .limit(1);

    if (roleFetchErr || !roleRows?.length) {
      return new Response(JSON.stringify({ error: `Role not found: ${targetRole}` }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { error: assignErr } = await adminClient
      .from('user_roles')
      .upsert(
        { user_id: profile.id, role_id: roleRows[0].id },
        { onConflict: 'user_id' }
      );
    if (assignErr) {
      return new Response(JSON.stringify({ error: assignErr.message }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    await callerClient.rpc('write_audit_log', {
      p_action: 'user.provisioned',
      p_entity: 'profiles',
      p_entity_id: profile.id,
      p_metadata: { email, role: targetRole },
    });

    return new Response(
      JSON.stringify({ profile_id: profile.id, auth_user_id: created.user.id, role: targetRole, roles: [targetRole] }),
      { status: 201, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
