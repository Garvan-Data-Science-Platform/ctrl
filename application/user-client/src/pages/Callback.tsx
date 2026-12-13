import { Button, CircularProgress, Stack, Typography } from '@mui/material'
import { Link, useNavigate, useSearchParams } from 'react-router'

import axios from 'axios'
import { useEffect, useState } from 'react'
import { loginFailureMessage, providerErrorMessage } from '@common/src/oidcLoginErrors'
import type { LoginSuccessResponse } from '@common/types/api/auth'
import { useAuth } from '../auth'

export default function Callback() {
  const [errorMessage, setErrorMessage] = useState('')

  const { login } = useAuth()
  const nav = useNavigate()

  const [searchParams] = useSearchParams()
  const code = searchParams.get('code')
  const state = searchParams.get('state')
  const providerError = searchParams.get('error')

  useEffect(() => {
    //Promise needed to fix annoying bug caused by React StrictMode (dev only)
    if (!handleCallbackPromise) {
      // The provider sends an error instead of a code when the login didn't complete
      if (!code) {
        setErrorMessage(providerErrorMessage(providerError))
        return
      }
      const redirectUri = `${window.location.href.split('/login').at(0)}/login/callback`
      // Plain axios: apiClient sends every 401 back to /login, which hides why the login was refused
      handleCallbackPromise = axios
        .post<LoginSuccessResponse>(import.meta.env.VITE_BACKEND_URL + '/auth/login/oidc', {
          code,
          provider: state,
          redirect_uri: redirectUri,
        })
        .then(({ data }) => {
          login(data)
          nav('/')
        })
        .catch((error) => {
          setErrorMessage(loginFailureMessage(error.response?.data?.details))
        })
    }
  }, [])

  return (
    <Stack
      gap={3}
      sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh' }}
    >
      {errorMessage ? (
        <>
          <Typography>Error: {errorMessage}</Typography>
          <Button component={Link} to="/">
            Go back
          </Button>
        </>
      ) : (
        <CircularProgress />
      )}
    </Stack>
  )
}

let handleCallbackPromise: Promise<void> | null = null
