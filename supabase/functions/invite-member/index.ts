import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': Deno.env.get('APP_ORIGIN') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: corsHeaders,
    })
  }

  const authorization = request.headers.get('Authorization')
  const token = authorization?.replace(/^Bearer\s+/i, '')
  if (!token) {
    return new Response(JSON.stringify({ error: 'Authentication required' }), {
      status: 401,
      headers: corsHeaders,
    })
  }

  let payload: { organizationId?: string; email?: string; role?: string }
  try {
    payload = await request.json()
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON body' }), {
      status: 400,
      headers: corsHeaders,
    })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: 'Invitation service is not configured' }), {
      status: 503,
      headers: corsHeaders,
    })
  }

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: userResult, error: userError } = await callerClient.auth.getUser(token)
  if (userError || !userResult.user) {
    return new Response(JSON.stringify({ error: 'Invalid session' }), {
      status: 401,
      headers: corsHeaders,
    })
  }

  const email = payload.email?.trim().toLowerCase()
  const allowedRoles = ['admin', 'manager', 'team_lead', 'employee']
  if (!payload.organizationId || !email || !payload.role || !allowedRoles.includes(payload.role)) {
    return new Response(JSON.stringify({ error: 'Organization, email, and role are required' }), {
      status: 400,
      headers: corsHeaders,
    })
  }

  const { data: invitationId, error: permissionError } = await callerClient.rpc('authorize_invitation', {
    p_organization_id: payload.organizationId,
    p_email: email,
    p_role: payload.role,
  })
  if (permissionError || !invitationId) {
    return new Response(JSON.stringify({ error: permissionError?.message || 'Invitation denied' }), {
      status: 403,
      headers: corsHeaders,
    })
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(email)
  if (inviteError) {
    if (inviteError.code === 'email_exists') {
      return new Response(JSON.stringify({
        invitationId,
        status: 'existing_account',
        message: 'The invited person must sign in and accept this invitation.',
      }), {
        status: 202,
        headers: corsHeaders,
      })
    }
    await adminClient
      .from('organization_invitations')
      .update({ status: 'revoked' })
      .eq('id', invitationId)
    return new Response(JSON.stringify({ error: 'Unable to send the invitation email' }), {
      status: 502,
      headers: corsHeaders,
    })
  }

  return new Response(JSON.stringify({ invitationId, status: 'pending' }), {
    status: 202,
    headers: corsHeaders,
  })
})
