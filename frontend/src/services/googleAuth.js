import api from './api'

// Exchange a Google Identity Services ID token for ProTracker JWTs
export const loginWithGoogle = async (credential) => {
  const response = await api.post('/auth/google/', { credential })
  return response.data
}
