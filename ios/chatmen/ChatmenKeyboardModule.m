#import <Foundation/Foundation.h>
#import <React/RCTBridgeModule.h>
#import <UIKit/UIKit.h>

static NSString * const ChatmenKeyboardAppGroupIdentifier = @"group.com.dply.chatmen.shared";
static NSString * const ChatmenKeyboardActivePersonaKey = @"keyboard.activePersona";
static NSString * const ChatmenKeyboardGeminiApiKeyKey = @"keyboard.geminiApiKey";
static NSString * const ChatmenKeyboardGeminiModelKey = @"keyboard.geminiModel";
static NSString * const ChatmenKeyboardLastUsedAtKey = @"keyboard.lastUsedAt";
static NSString * const ChatmenKeyboardHasFullAccessKey = @"keyboard.hasFullAccess";
static NSString * const ChatmenKeyboardChatmenAccessGrantedKey = @"keyboard.chatmenAccessGranted";
static NSString * const ChatmenKeyboardProxySupabaseUrlKey = @"keyboard.proxySupabaseUrl";
static NSString * const ChatmenKeyboardProxyAccessTokenKey = @"keyboard.proxyAccessToken";
static NSString * const ChatmenKeyboardProxyTokenExpiresAtKey = @"keyboard.proxyTokenExpiresAt";
static NSString * const ChatmenKeyboardProxyRefreshTokenKey = @"keyboard.proxyRefreshToken";
static NSString * const ChatmenKeyboardProxySupabaseAnonKeyKey = @"keyboard.proxySupabaseAnonKey";
static NSString * const ChatmenKeyboardIdentifier = @"com.dply.chatmen.keyboard";

@interface ChatmenKeyboardModule : NSObject <RCTBridgeModule>
@end

@implementation ChatmenKeyboardModule

RCT_EXPORT_MODULE();

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

- (NSUserDefaults *)sharedDefaults
{
  return [[NSUserDefaults alloc] initWithSuiteName:ChatmenKeyboardAppGroupIdentifier];
}

RCT_REMAP_METHOD(getStatus,
                 getStatusWithResolver:(RCTPromiseResolveBlock)resolve
                 rejecter:(RCTPromiseRejectBlock)reject)
{
  NSUserDefaults *defaults = [self sharedDefaults];
  if (!defaults) {
    resolve(@{
      @"enabled": @NO,
      @"active": @NO,
      @"id": ChatmenKeyboardIdentifier,
    });
    return;
  }

  NSTimeInterval lastUsedAt = [defaults doubleForKey:ChatmenKeyboardLastUsedAtKey];
  BOOL hasFullAccess = [defaults boolForKey:ChatmenKeyboardHasFullAccessKey];
  resolve(@{
    @"enabled": @(lastUsedAt > 0),
    @"fullAccess": @(hasFullAccess),
    @"active": @NO,
    @"id": ChatmenKeyboardIdentifier,
  });
}

RCT_REMAP_METHOD(openInputMethodSettings,
                 openInputMethodSettingsWithResolver:(RCTPromiseResolveBlock)resolve
                 rejecter:(RCTPromiseRejectBlock)reject)
{
  dispatch_async(dispatch_get_main_queue(), ^{
    UIApplication *application = UIApplication.sharedApplication;
    NSURL *keyboardSettingsURL = [NSURL URLWithString:@"App-Prefs:root=General&path=Keyboard"];
    NSURL *legacyKeyboardSettingsURL = [NSURL URLWithString:@"prefs:root=General&path=Keyboard"];
    NSURL *settingsURL = [NSURL URLWithString:UIApplicationOpenSettingsURLString];

#if TARGET_OS_SIMULATOR
    if (keyboardSettingsURL != nil && [application canOpenURL:keyboardSettingsURL]) {
      [application openURL:keyboardSettingsURL
                   options:@{}
         completionHandler:^(__unused BOOL success) {
           resolve([NSNull null]);
         }];
      return;
    }

    if (legacyKeyboardSettingsURL != nil && [application canOpenURL:legacyKeyboardSettingsURL]) {
      [application openURL:legacyKeyboardSettingsURL
                   options:@{}
         completionHandler:^(__unused BOOL success) {
           resolve([NSNull null]);
         }];
      return;
    }
#endif

    if (settingsURL != nil && [application canOpenURL:settingsURL]) {
      [application openURL:settingsURL
                   options:@{}
         completionHandler:^(__unused BOOL success) {
           resolve([NSNull null]);
         }];
      return;
    }

    resolve([NSNull null]);
  });
}

RCT_REMAP_METHOD(showInputMethodPicker,
                 showInputMethodPickerWithResolver:(RCTPromiseResolveBlock)resolve
                 rejecter:(RCTPromiseRejectBlock)reject)
{
  resolve([NSNull null]);
}

RCT_REMAP_METHOD(setActivePersona,
                 setActivePersona:(NSString *)label
                 resolver:(RCTPromiseResolveBlock)resolve
                 rejecter:(RCTPromiseRejectBlock)reject)
{
  NSUserDefaults *defaults = [self sharedDefaults];
  if (defaults == nil) {
    resolve([NSNull null]);
    return;
  }

  if (label != nil && label.length > 0) {
    [defaults setObject:label forKey:ChatmenKeyboardActivePersonaKey];
  } else {
    [defaults removeObjectForKey:ChatmenKeyboardActivePersonaKey];
  }

  [defaults synchronize];
  resolve([NSNull null]);
}

RCT_REMAP_METHOD(setRuntimeConfig,
                 setRuntimeConfig:(NSString *)apiKey
                 model:(NSString *)model
                 resolver:(RCTPromiseResolveBlock)resolve
                 rejecter:(RCTPromiseRejectBlock)reject)
{
  NSUserDefaults *defaults = [self sharedDefaults];
  if (defaults == nil) {
    resolve([NSNull null]);
    return;
  }

  if (apiKey != nil && apiKey.length > 0) {
    [defaults setObject:apiKey forKey:ChatmenKeyboardGeminiApiKeyKey];
  } else {
    [defaults removeObjectForKey:ChatmenKeyboardGeminiApiKeyKey];
  }

  if (model != nil && model.length > 0) {
    [defaults setObject:model forKey:ChatmenKeyboardGeminiModelKey];
  } else {
    [defaults removeObjectForKey:ChatmenKeyboardGeminiModelKey];
  }

  [defaults synchronize];
  resolve([NSNull null]);
}

RCT_REMAP_METHOD(setChatmenAccess,
                 setChatmenAccess:(BOOL)enabled
                 resolver:(RCTPromiseResolveBlock)resolve
                 rejecter:(RCTPromiseRejectBlock)reject)
{
  NSUserDefaults *defaults = [self sharedDefaults];
  if (defaults == nil) {
    resolve([NSNull null]);
    return;
  }

  [defaults setBool:enabled forKey:ChatmenKeyboardChatmenAccessGrantedKey];
  [defaults synchronize];
  resolve([NSNull null]);
}

RCT_REMAP_METHOD(setProxyConfig,
                 setProxyConfig:(NSString *)supabaseUrl
                 accessToken:(NSString *)accessToken
                 expiresAtMs:(double)expiresAtMs
                 refreshToken:(NSString *)refreshToken
                 supabaseAnonKey:(NSString *)supabaseAnonKey
                 resolver:(RCTPromiseResolveBlock)resolve
                 rejecter:(RCTPromiseRejectBlock)reject)
{
  NSUserDefaults *defaults = [self sharedDefaults];
  if (defaults == nil) {
    resolve([NSNull null]);
    return;
  }

  if (supabaseUrl != nil && supabaseUrl.length > 0) {
    [defaults setObject:supabaseUrl forKey:ChatmenKeyboardProxySupabaseUrlKey];
  } else {
    [defaults removeObjectForKey:ChatmenKeyboardProxySupabaseUrlKey];
  }

  if (accessToken != nil && accessToken.length > 0) {
    [defaults setObject:accessToken forKey:ChatmenKeyboardProxyAccessTokenKey];
    [defaults setDouble:expiresAtMs forKey:ChatmenKeyboardProxyTokenExpiresAtKey];
  } else {
    [defaults removeObjectForKey:ChatmenKeyboardProxyAccessTokenKey];
    [defaults removeObjectForKey:ChatmenKeyboardProxyTokenExpiresAtKey];
  }

  if (refreshToken != nil && refreshToken.length > 0) {
    [defaults setObject:refreshToken forKey:ChatmenKeyboardProxyRefreshTokenKey];
  } else {
    [defaults removeObjectForKey:ChatmenKeyboardProxyRefreshTokenKey];
  }

  // The Supabase publishable (anon) key is required as the `apikey` header when
  // the keyboard refreshes the access token directly via Supabase's auth endpoint.
  // Pushed every sync because it's bundled in the host's env, not secret.
  if (supabaseAnonKey != nil && supabaseAnonKey.length > 0) {
    [defaults setObject:supabaseAnonKey forKey:ChatmenKeyboardProxySupabaseAnonKeyKey];
  }

  [defaults synchronize];
  resolve([NSNull null]);
}

RCT_REMAP_METHOD(getProxyConfig,
                 getProxyConfigWithResolver:(RCTPromiseResolveBlock)resolve
                 rejecter:(RCTPromiseRejectBlock)reject)
{
  NSUserDefaults *defaults = [self sharedDefaults];
  if (defaults == nil) {
    resolve([NSNull null]);
    return;
  }

  NSString *url = [defaults stringForKey:ChatmenKeyboardProxySupabaseUrlKey] ?: @"";
  NSString *accessToken = [defaults stringForKey:ChatmenKeyboardProxyAccessTokenKey] ?: @"";
  NSString *refreshToken = [defaults stringForKey:ChatmenKeyboardProxyRefreshTokenKey] ?: @"";
  double expiresAtMs = [defaults doubleForKey:ChatmenKeyboardProxyTokenExpiresAtKey];

  resolve(@{
    @"supabaseUrl": url,
    @"accessToken": accessToken,
    @"refreshToken": refreshToken,
    @"expiresAtMs": @(expiresAtMs),
  });
}

@end
