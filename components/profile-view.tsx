'use client'

import { useEffect, useRef, useState } from 'react'
import { signIn } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { changePassword, deleteOwnAccount, updateProfile } from '@/app/actions/profile'
import { PasswordInput } from '@/components/ui-feedback'
import { compressImageFileInBrowser } from '@/lib/image-compression-client'
import { getCities, getCountries, getStates } from '@/lib/locations'

export type ProfileUser = {
  id: string
  email: string
  name: string
  phone: string | null
  alternatePhone: string | null
  avatarDataUrl: string | null
  dateOfBirth: string | null
  gender: string | null
  addressLine1: string | null
  addressLine2: string | null
  country: string | null
  state: string | null
  city: string | null
  pincode: string | null
  companyName: string | null
  designation: string | null
  bio: string | null
  role: string
  createdAt: string
}

const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)

export default function ProfileView({
  initialUser,
  initialTab = 'profile',
}: {
  initialUser: ProfileUser
  initialTab?: 'profile' | 'password'
}) {
  const router = useRouter()
  const changePwdSectionRef = useRef<HTMLFormElement>(null)
  const currentPwdInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const wantsPwd =
      initialTab === 'password' ||
      (typeof window !== 'undefined' &&
        (window.location.search.includes('tab=password') || window.location.hash === '#change-password'))
    if (!wantsPwd) return
    const timer = window.setTimeout(() => {
      changePwdSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      currentPwdInputRef.current?.focus({ preventScroll: true })
    }, 120)
    return () => window.clearTimeout(timer)
  }, [initialTab])

  const [name, setName] = useState(initialUser.name ?? '')
  const [phone, setPhone] = useState(initialUser.phone ?? '')
  const [alternatePhone, setAlternatePhone] = useState(initialUser.alternatePhone ?? '')
  const [avatarDataUrl, setAvatarDataUrl] = useState<string | null>(initialUser.avatarDataUrl ?? null)
  const [dateOfBirth, setDateOfBirth] = useState(initialUser.dateOfBirth ?? '')
  const [gender, setGender] = useState(initialUser.gender ?? '')
  const [addressLine1, setAddressLine1] = useState(initialUser.addressLine1 ?? '')
  const [addressLine2, setAddressLine2] = useState(initialUser.addressLine2 ?? '')
  const [country, setCountry] = useState(initialUser.country ?? '')
  const [stateVal, setStateVal] = useState(initialUser.state ?? '')
  const [city, setCity] = useState(initialUser.city ?? '')
  const [pincode, setPincode] = useState(initialUser.pincode ?? '')
  const [companyName, setCompanyName] = useState(initialUser.companyName ?? '')
  const [designation, setDesignation] = useState(initialUser.designation ?? '')
  const [bio, setBio] = useState(initialUser.bio ?? '')

  const [profileMsg, setProfileMsg] = useState('')
  const [profileErr, setProfileErr] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [pwdMsg, setPwdMsg] = useState('')
  const [pwdErr, setPwdErr] = useState('')
  const [savingPwd, setSavingPwd] = useState(false)

  // Delete account state
  const [deleteConfirm, setDeleteConfirm] = useState('')
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteReason, setDeleteReason] = useState('')
  const [deleteErr, setDeleteErr] = useState('')
  const [deleting, setDeleting] = useState(false)

  const countries = getCountries()
  const states = getStates(country)
  const cities = getCities(country, stateVal)

  async function handleAvatarUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setProfileErr('Please choose a valid image file (PNG, JPG, JPEG, WEBP, BMP, or AVIF).')
      return
    }
    setProfileErr('')
    try {
      const { dataUrl } = await compressImageFileInBrowser(file, {
        maxDimension: 360,
        targetMaxBytes: 50_000,
      })
      setAvatarDataUrl(dataUrl)
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Could not process selected photo.')
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault()
    setProfileErr('')
    setProfileMsg('')
    setSavingProfile(true)
    try {
      const res = await updateProfile({
        name,
        phone,
        alternatePhone,
        avatarDataUrl,
        dateOfBirth,
        gender,
        addressLine1,
        addressLine2,
        country,
        state: stateVal,
        city,
        pincode,
        companyName,
        designation,
        bio,
      })
      if (res.error) setProfileErr(res.error)
      else {
        setProfileMsg('Profile saved successfully.')
        router.refresh()
      }
    } catch {
      setProfileErr('Could not save profile.')
    } finally {
      setSavingProfile(false)
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault()
    setPwdErr('')
    setPwdMsg('')
    setSavingPwd(true)
    try {
      const res = await changePassword({ currentPassword, newPassword, confirmPassword })
      if (res.error) {
        setPwdErr(res.error)
      } else {
        // Refresh session cookie with updated password fingerprint
        await signIn('credentials', {
          email: initialUser.email,
          password: newPassword,
          redirect: false,
        })
        setCurrentPassword('')
        setNewPassword('')
        setConfirmPassword('')
        setPwdMsg('Password changed successfully. A confirmation email has been sent.')
        router.refresh()
      }
    } catch {
      setPwdErr('Could not change password.')
    } finally {
      setSavingPwd(false)
    }
  }

  async function handleDeleteAccount(e: React.FormEvent) {
    e.preventDefault()
    setDeleteErr('')
    setDeleting(true)
    try {
      const res = await deleteOwnAccount({
        confirmationText: deleteConfirm,
        password: deletePassword,
        reason: deleteReason,
      })
      if (res.error) {
        setDeleteErr(res.error)
        setDeleting(false)
        return
      }
      try {
        await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin', redirect: 'manual' })
      } catch {
        // Ignore fetch redirect errors; cookies are cleared and we redirect below
      }
      window.location.replace('/sign-in?deleted=1')
    } catch (err) {
      setDeleteErr(err instanceof Error ? err.message : 'Could not delete account.')
      setDeleting(false)
    }
  }

  const initials = (name || initialUser.name)
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  return (
    <div className="profile-sections">
      <form className="section-card" onSubmit={handleSaveProfile}>
        <div className="section-card-head">
          <div>
            <h2>Personal &amp; Contact Information</h2>
            <p>Fields marked with <span className="req-star">*</span> are required.</p>
          </div>
          <button type="submit" className="primary-button" disabled={savingProfile}>
            {icon('save')} {savingProfile ? 'Saving…' : 'Save profile'}
          </button>
        </div>

        {profileErr && (
          <div className="action-error" role="alert">
            {icon('error')} <span>{profileErr}</span>
          </div>
        )}
        {profileMsg && (
          <div className="auth-success" role="status">
            {icon('check')} <span>{profileMsg}</span>
          </div>
        )}

        <div className="avatar-upload-row">
          <div className="profile-avatar-lg">
            {avatarDataUrl ? <img src={avatarDataUrl} alt="Profile avatar" /> : <span>{initials}</span>}
          </div>
          <div className="avatar-upload-controls">
            <label className="map-button upload-btn">
              {icon('add')} Upload photo
              <input type="file" accept="image/png,image/jpeg,image/webp,image/bmp,image/avif" hidden onChange={handleAvatarUpload} />
            </label>
            {avatarDataUrl && (
              <button type="button" className="map-button" onClick={() => setAvatarDataUrl(null)}>
                Remove photo
              </button>
            )}
            <small>JPG, PNG, WEBP, BMP, or AVIF — auto-compressed to ~50 KB.</small>
          </div>
        </div>

        <h3 className="profile-subhead">Identity &amp; Contact</h3>
        <div className="profile-grid">
          <label>
            <span>Full name <span className="req-star">*</span></span>
            <input name="name" required minLength={2} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} placeholder="Enter your full name" />
          </label>
          <label>
            <span>Email address (read-only)</span>
            <input name="email" value={initialUser.email} readOnly disabled />
          </label>
          <label>
            <span>Mobile number <span className="req-star">*</span></span>
            <input name="phone" required type="tel" maxLength={24} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="e.g. +91 98765 43210" />
          </label>
          <label>
            <span>Alternate number</span>
            <input name="alternatePhone" type="tel" maxLength={24} value={alternatePhone} onChange={(e) => setAlternatePhone(e.target.value)} placeholder="Optional secondary number" />
          </label>
          <label>
            <span>Date of birth</span>
            <input name="dateOfBirth" type="date" value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} />
          </label>
          <label>
            <span>Gender</span>
            <select name="gender" value={gender} onChange={(e) => setGender(e.target.value)}>
              <option value="">Select gender</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
              <option value="Non-binary">Non-binary</option>
              <option value="Prefer not to say">Prefer not to say</option>
            </select>
          </label>
        </div>

        <h3 className="profile-subhead">Address</h3>
        <div className="profile-grid">
          <label>
            <span>Address line 1</span>
            <input name="addressLine1" maxLength={200} value={addressLine1} onChange={(e) => setAddressLine1(e.target.value)} placeholder="Street address, building, flat" />
          </label>
          <label>
            <span>Address line 2</span>
            <input name="addressLine2" maxLength={200} value={addressLine2} onChange={(e) => setAddressLine2(e.target.value)} placeholder="Landmark, locality (optional)" />
          </label>
          <label>
            <span>Country <span className="req-star">*</span></span>
            <select
              name="country"
              required
              value={country}
              onChange={(e) => {
                setCountry(e.target.value)
                setStateVal('')
                setCity('')
              }}
            >
              <option value="">Select country</option>
              {countries.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            <span>State <span className="req-star">*</span></span>
            <select
              name="state"
              required
              disabled={!country}
              value={stateVal}
              onChange={(e) => {
                setStateVal(e.target.value)
                setCity('')
              }}
            >
              <option value="">Select state</option>
              {states.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            <span>City <span className="req-star">*</span></span>
            <select
              name="city"
              required
              disabled={!stateVal}
              value={city}
              onChange={(e) => setCity(e.target.value)}
            >
              <option value="">Select city</option>
              {cities.map((ct) => (
                <option key={ct} value={ct}>{ct}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Pincode / Postal code</span>
            <input name="pincode" maxLength={16} value={pincode} onChange={(e) => setPincode(e.target.value)} placeholder="e.g. 400001" />
          </label>
        </div>

        <h3 className="profile-subhead">Work &amp; Organization</h3>
        <div className="profile-grid">
          <label>
            <span>Company / Business name</span>
            <input name="companyName" maxLength={120} value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="Your company or agency name" />
          </label>
          <label>
            <span>Designation</span>
            <input name="designation" maxLength={80} value={designation} onChange={(e) => setDesignation(e.target.value)} placeholder="e.g. Senior Field Executive" />
          </label>
          <label className="full-span">
            <span>Bio / Territory notes</span>
            <textarea name="bio" rows={3} maxLength={500} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Short bio or assigned territory summary" />
          </label>
        </div>
      </form>

      <form
        id="change-password"
        ref={changePwdSectionRef}
        className={`section-card ${initialTab === 'password' ? 'section-highlight' : ''}`}
        onSubmit={handleChangePassword}
      >
        <div className="section-card-head">
          <div>
            <h2>Change Password</h2>
            <p>Must be 10+ characters with uppercase, lowercase, number, and special symbol.</p>
          </div>
          <button type="submit" className="primary-button" disabled={savingPwd}>
            {icon('key')} {savingPwd ? 'Updating…' : 'Update password'}
          </button>
        </div>
        {pwdErr && (
          <div className="action-error" role="alert">
            {icon('error')} <span>{pwdErr}</span>
          </div>
        )}
        {pwdMsg && (
          <div className="auth-success" role="status">
            {icon('check')} <span>{pwdMsg}</span>
          </div>
        )}
        <div className="profile-grid">
          <label>
            <span>Current password <span className="req-star">*</span></span>
            <PasswordInput
              ref={currentPwdInputRef}
              name="currentPassword"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Enter current password"
            />
          </label>
          <label>
            <span>New password <span className="req-star">*</span></span>
            <PasswordInput
              name="newPassword"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="10+ chars with symbol"
            />
          </label>
          <label>
            <span>Confirm new password <span className="req-star">*</span></span>
            <PasswordInput
              name="confirmPassword"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
            />
          </label>
        </div>
      </form>

      <form className="section-card danger-card" onSubmit={handleDeleteAccount}>
        <div className="section-card-head">
          <div>
            <h2>Delete Account</h2>
            <p>
              Soft-deletes your account. Historical data is preserved, your email stays permanently reserved, and you can
              never log in again.
            </p>
          </div>
          <button type="submit" className="punch-out" disabled={deleting}>
            {icon('delete_forever')} {deleting ? 'Deleting…' : 'Delete account'}
          </button>
        </div>
        {deleteErr && (
          <div className="action-error" role="alert">
            {icon('error')} <span>{deleteErr}</span>
          </div>
        )}
        <div className="profile-grid">
          <label>
            <span>Type DELETE to confirm <span className="req-star">*</span></span>
            <input
              name="confirmationText"
              required
              value={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.target.value)}
              placeholder="Type DELETE"
            />
          </label>
          <label>
            <span>Re-enter your password <span className="req-star">*</span></span>
            <PasswordInput
              name="deletePassword"
              required
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              placeholder="Enter current password"
            />
          </label>
          <label className="full-span">
            <span>Reason (optional)</span>
            <input
              name="deleteReason"
              maxLength={300}
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
              placeholder="Optional feedback for leaving"
            />
          </label>
        </div>
      </form>
    </div>
  )
}
