import { describe, expect, it } from 'vitest'
import { linkResult } from './linkResult'

describe('linkResult', () => {
  it('ignores an ordinary address', () => {
    expect(linkResult('?checkin=1')).toBeNull()
  })

  it.each(['?google_health=connected', '?oura=connected'])('recognises a new link in %s', search => {
    expect(linkResult(search)).toEqual({ linked: true, error: '' })
  })

  it.each([
    ['?google_health=scope_denied', /did not grant every required/],
    ['?google_health=other', /Could not link Google Health/],
    ['?oura=denied', /Oura authorization was cancelled/],
    ['?oura=other', /Could not connect Oura/],
  ])('explains the failure in %s', (search, error) => {
    expect(linkResult(search)).toEqual({ linked: false, error: expect.stringMatching(error) })
  })
})
