// Says whether an installer was built by this project's own workflow.
//
// The installer is not signed with a Windows certificate, so Windows cannot tell a till who made
// it. GitHub can: when the release workflow has built an installer, GitHub vouches for the file
// through Sigstore, in a small proof that is published beside it. The proof holds the file's
// SHA-256, and a certificate naming the repository, the workflow and the branch it came from.
// Nobody keeps a key for it, so there is none to lose or to have stolen.
//
// A till installs nothing by itself without that proof. An installer that somebody uploads to the
// releases page by hand, one built from another branch, and an old installer offered under a newer
// version number are all refused.
//
// What it cannot stop is somebody who can merge into main: the workflow would build their code and
// vouch for it, as it would with a bought certificate kept in the same place.

const { createHash } = require('node:crypto');
const { createReadStream } = require('node:fs');

const ISSUER = 'https://token.actions.githubusercontent.com';
const IN_TOTO = 'application/vnd.in-toto+json';
const PROVENANCE = 'https://slsa.dev/provenance/v1';

// Sigstore's names for what its certificate says about the run that built the file.
const RUNNER = '1.3.6.1.4.1.57264.1.11';
const SOURCE_REF = '1.3.6.1.4.1.57264.1.14';
const REPOSITORY_ID = '1.3.6.1.4.1.57264.1.15';

const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The name electron-builder gives the installer of a version (artifactName in its config). */
function installerName(version) {
  return `Zirr-POS-Setup-${version}.exe`;
}

/** Where the proof of a version is published, or null for something that is not a version. */
function proofUrl(trust, version) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) return null;
  return trust.proofUrl.replace('{version}', version).replace('{file}', installerName(version));
}

/**
 * What the certificate has to say, in the form @sigstore/verify takes. The repository is known by its number, which survives a rename
 * and cannot be taken by whoever registers the old name.
 */
function certificateRules(trust) {
  const [workflow, ref] = [trust.workflow, trust.ref].map(literal);
  return {
    subjectAlternativeName: `^https://github\\.com/[^/]+/[^/]+/${workflow}@${ref}$`,
    extensions: { issuer: ISSUER },
    oids: [
      [RUNNER, 'github-hosted'],
      [SOURCE_REF, trust.ref],
      [REPOSITORY_ID, trust.repositoryId],
    ].map(([oid, value]) => ({
      oid: { id: oid.split('.').map(Number) },
      value: Buffer.from(value),
    })),
  };
}

/** True when the proof's statement names this file, under this version's name. */
function namesInstaller(proof, version, sha256) {
  const envelope = proof?.dsseEnvelope;
  if (envelope?.payloadType !== IN_TOTO || typeof envelope.payload !== 'string') return false;
  let statement;
  try {
    statement = JSON.parse(Buffer.from(envelope.payload, 'base64').toString('utf8'));
  } catch {
    return false;
  }
  if (statement?.predicateType !== PROVENANCE || !Array.isArray(statement.subject)) return false;
  const name = installerName(version);
  return statement.subject.some(
    (subject) => subject?.name === name && subject.digest?.sha256 === sha256,
  );
}

function sha256Of(file) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(file)
      .on('error', reject)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')));
  });
}

/**
 * Throws unless `proof` shows that `file` is the installer of `version`, built by the workflow in
 * `trust`. `cachePath` is where Sigstore's own public keys are kept between checks.
 */
async function checkInstaller({ file, version, proof, trust, cachePath }) {
  const sha256 = await sha256Of(file);
  if (!namesInstaller(proof, version, sha256)) {
    throw new Error(`The proof is not for this ${installerName(version)}`);
  }
  // Loaded here and not at the top: a till that has nothing to install never needs them.
  const { bundleFromJSON } = require('@sigstore/bundle');
  const { getTrustedRoot } = require('@sigstore/tuf');
  const { Verifier, toSignedEntity, toTrustMaterial } = require('@sigstore/verify');
  const trustedRoot = await getTrustedRoot({ cachePath });
  new Verifier(toTrustMaterial(trustedRoot)).verify(
    toSignedEntity(bundleFromJSON(proof)),
    certificateRules(trust),
  );
}

module.exports = { installerName, proofUrl, certificateRules, namesInstaller, checkInstaller };
