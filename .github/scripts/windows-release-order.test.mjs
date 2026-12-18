import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('candidate qualification and local signing precede destructive rollback; upload and publication follow successful recovery',()=>{
 const workflow=readFileSync(new URL('../workflows/windows-qualified-core.yml',import.meta.url),'utf8');
 const legacy=workflow.indexOf('name: Windows real installer and component qualification');
 const sign=workflow.indexOf('name: Sign only matching qualified resources');
 const rollback=workflow.indexOf('name: Upgrade current Stable Core and verify retained-core recovery');
 const upload=workflow.indexOf('name: release-components-windows');
 const installerUpload=workflow.indexOf('name: qualified-core-windows');
 const publish=workflow.indexOf('  publish-components:');
 assert.ok(legacy>=0&&legacy<sign&&sign<rollback&&rollback<upload&&upload<installerUpload&&installerUpload<publish);
 const rollbackStep=workflow.slice(rollback,upload);
 assert.match(rollbackStep,/-Baseline StableCurrent -EvidenceDirectory \$dist -ExistingInstallation \$existingInstallation/);
 assert.match(rollbackStep,/Current Stable upgrade and recovery receipt is incomplete/);
 assert.match(workflow.slice(publish),/needs: qualify-and-sign/);
 assert.doesNotMatch(workflow.slice(rollback,publish),/continue-on-error: true/);
});
