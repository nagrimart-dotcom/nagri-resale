/**
 * Static verification checklist for Nagri Resale's Firestore security payloads.
 * Run in Firebase Emulator Suite when testing locally with @firebase/rules-unit-testing.
 */
export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Unauthenticated read /users/u1', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Non-owner read /users/victim', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Non-admin list /users', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Self-assigned role master_super_admin on /users create', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Shadow field isVerified on /users create', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Client-spoofed createdAt timestamp on /users create', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Unverified email spoofing Master Super Admin', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Non-owner Super Admin adding authorized_admins doc', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Deleting protected Master Super Admin entry', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Non-admin creating category', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Non-https image_url in category', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Poisoned 1500-char category ID', expected: 'PERMISSION_DENIED' },
  { id: 13, name: 'Non-admin updating sold status on /products/hatchback-swift', expected: 'PERMISSION_DENIED' },
  { id: 14, name: 'Non-admin deleting /products/hatchback-swift', expected: 'PERMISSION_DENIED' },
  { id: 15, name: 'Non-admin creating /deleted_products tombstone', expected: 'PERMISSION_DENIED' },
  { id: 16, name: 'Non-admin reading or listing /deletion_jobs', expected: 'PERMISSION_DENIED' },
  { id: 17, name: 'Shadow field or >8 photos on /products create', expected: 'PERMISSION_DENIED' },
  { id: 18, name: 'Path traversal or javascript: URL in product photo', expected: 'PERMISSION_DENIED' },
  { id: 19, name: 'Mismatched status vs sold flag on /products write', expected: 'PERMISSION_DENIED' },
  { id: 20, name: 'Non-admin creating or updating /homepage_sections', expected: 'PERMISSION_DENIED' },
  { id: 21, name: 'Deleting built-in /homepage_sections/featured section', expected: 'PERMISSION_DENIED' },
  { id: 22, name: 'Homepage section with >50 productIds or javascript: imageUrl', expected: 'PERMISSION_DENIED' },
] as const;
