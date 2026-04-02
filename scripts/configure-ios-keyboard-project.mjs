import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const xcode = require('xcode');

const projectPath = path.resolve('ios/chatmen.xcodeproj/project.pbxproj');
const project = xcode.project(projectPath);
project.parseSync();

const appTargetName = 'chatmen';
const appBundleId = 'com.anonymous.chatmen';
const extensionTargetName = 'ChatmenKeyboardExtension';
const extensionBundleId = 'com.anonymous.chatmen.keyboard';

const rootGroupKey = project.getFirstProject().firstProject.mainGroup;
const appGroupKey = findGroupUuid(project, appTargetName);

if (!appGroupKey) {
  throw new Error(`Could not find the "${appTargetName}" group in the iOS project.`);
}

let extensionGroupKey = findGroupUuid(project, extensionTargetName);
if (!extensionGroupKey) {
  extensionGroupKey = project.pbxCreateGroup(extensionTargetName, extensionTargetName);
  project.addToPbxGroup(extensionGroupKey, rootGroupKey);
}

const appTargetUuid = findTargetUuid(project, appTargetName);
if (!appTargetUuid) {
  throw new Error(`Could not find the "${appTargetName}" target in the iOS project.`);
}

let extensionTargetUuid = findTargetUuid(project, extensionTargetName);
if (!extensionTargetUuid) {
  extensionTargetUuid = project.addTarget(
    extensionTargetName,
    'app_extension',
    extensionTargetName,
    extensionBundleId
  ).uuid;
}

ensureBuildPhase(project, 'PBXSourcesBuildPhase', 'Sources', extensionTargetUuid);
ensureBuildPhase(project, 'PBXFrameworksBuildPhase', 'Frameworks', extensionTargetUuid);
ensureBuildPhase(project, 'PBXResourcesBuildPhase', 'Resources', extensionTargetUuid);
ensureTargetDependency(project, appTargetUuid, extensionTargetUuid);

ensureGroupFile(project, 'chatmen/ChatmenKeyboardModule.m', appGroupKey, 'source', appTargetUuid);
ensureGroupFile(project, 'chatmen/chatmen.entitlements', appGroupKey, 'file');

ensureGroupFile(
  project,
  'KeyboardViewController.swift',
  extensionGroupKey,
  'source',
  extensionTargetUuid
);
ensureGroupFile(project, 'Info.plist', extensionGroupKey, 'file');
ensureGroupFile(
  project,
  'ChatmenKeyboardExtension.entitlements',
  extensionGroupKey,
  'file'
);
ensureGroupFile(
  project,
  'chatmen-mark-transparent.png',
  extensionGroupKey,
  'resource',
  extensionTargetUuid
);
ensureGroupFile(
  project,
  'chatmen-wordmark-transparent.png',
  extensionGroupKey,
  'resource',
  extensionTargetUuid
);

project.updateBuildProperty(
  'CODE_SIGN_ENTITLEMENTS',
  '"chatmen/chatmen.entitlements"',
  undefined,
  appTargetName
);
updateTargetBuildSettings(project, appTargetUuid, {
  CODE_SIGN_ENTITLEMENTS: '"chatmen/chatmen.entitlements"',
  PRODUCT_BUNDLE_IDENTIFIER: appBundleId,
});
updateTargetBuildSettings(project, extensionTargetUuid, {
  APPLICATION_EXTENSION_API_ONLY: 'YES',
  CODE_SIGN_ENTITLEMENTS: '"ChatmenKeyboardExtension/ChatmenKeyboardExtension.entitlements"',
  CURRENT_PROJECT_VERSION: '1',
  INFOPLIST_FILE: '"ChatmenKeyboardExtension/Info.plist"',
  IPHONEOS_DEPLOYMENT_TARGET: '15.1',
  MARKETING_VERSION: '1.0',
  PRODUCT_BUNDLE_IDENTIFIER: `"${extensionBundleId}"`,
  SWIFT_VERSION: '5.0',
  TARGETED_DEVICE_FAMILY: '"1,2"',
});

let projectText = project.writeSync();
projectText = projectText
  .replaceAll('fileEncoding = undefined; ', '')
  .replaceAll('lastKnownFileType = undefined; ', '')
  .replaceAll('explicitFileType = undefined; ', '')
  .replaceAll('isa = "PBXGroup";', 'isa = PBXGroup;');

fs.writeFileSync(projectPath, projectText);

function findGroupUuid(projectRef, name) {
  const groups = projectRef.hash.project.objects.PBXGroup ?? {};
  for (const [key, value] of Object.entries(groups)) {
    if (key.endsWith('_comment') && normalizeComment(value) === name) {
      return key.replace(/_comment$/, '');
    }
  }

  return null;
}

function findTargetUuid(projectRef, name) {
  const targets = projectRef.pbxNativeTargetSection();
  for (const [key, value] of Object.entries(targets)) {
    if (key.endsWith('_comment') && normalizeComment(value) === name) {
      return key.replace(/_comment$/, '');
    }
  }

  return null;
}

function ensureBuildPhase(projectRef, type, comment, targetUuid) {
  if (hasBuildPhase(projectRef, type, comment, targetUuid)) {
    return;
  }

  projectRef.addBuildPhase([], type, comment, targetUuid);
}

function hasBuildPhase(projectRef, type, comment, targetUuid) {
  const target = projectRef.pbxNativeTargetSection()[targetUuid];
  const section = projectRef.hash.project.objects[type] ?? {};

  if (!target?.buildPhases?.length) {
    return false;
  }

  return target.buildPhases.some((phase) => {
    const phaseComment = section[`${phase.value}_comment`] ?? phase.comment;
    return phaseComment === comment;
  });
}

function updateTargetBuildSettings(projectRef, targetUuid, updates) {
  const target = projectRef.pbxNativeTargetSection()[targetUuid];
  const configListUuid = target?.buildConfigurationList;
  if (!configListUuid) {
    return;
  }

  const configurationList = projectRef.pbxXCConfigurationList()[configListUuid];
  if (!configurationList?.buildConfigurations?.length) {
    return;
  }

  for (const configurationRef of configurationList.buildConfigurations) {
    const configuration = projectRef.pbxXCBuildConfigurationSection()[configurationRef.value];
    if (!configuration) {
      continue;
    }

    configuration.buildSettings = {
      ...configuration.buildSettings,
      ...updates,
    };
  }
}

function ensureTargetDependency(projectRef, hostTargetUuid, dependencyTargetUuid) {
  const hostTarget = projectRef.pbxNativeTargetSection()[hostTargetUuid];
  if (!hostTarget) {
    return;
  }

  const dependencySections = projectRef.hash.project.objects;
  dependencySections.PBXTargetDependency ||= {};
  dependencySections.PBXContainerItemProxy ||= {};

  const existingDependency = (hostTarget.dependencies ?? []).some((entry) => {
    const dependency = dependencySections.PBXTargetDependency[entry.value];
    return dependency?.target === dependencyTargetUuid;
  });

  if (existingDependency) {
    return;
  }

  projectRef.addTargetDependency(hostTargetUuid, [dependencyTargetUuid]);
}

function ensureGroupFile(projectRef, relativePath, groupKey, kind, targetUuid) {
  if (projectRef.hasFile(relativePath)) {
    return;
  }

  if (kind === 'source') {
    projectRef.addSourceFile(relativePath, { target: targetUuid }, groupKey);
    return;
  }

  if (kind === 'resource') {
    projectRef.addResourceFile(relativePath, { target: targetUuid }, groupKey);
    return;
  }

  projectRef.addFile(relativePath, groupKey);
}

function normalizeComment(value) {
  return String(value).replace(/^"+|"+$/g, '');
}
