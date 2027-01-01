Pod::Spec.new do |s|
  s.name           = 'KeyBackup'
  s.version        = '1.0.0'
  s.summary        = 'Keeps the key to a study in iCloud Keychain'
  s.license        = 'MIT'
  s.author         = 'Divine Creative Ministries'
  s.homepage       = 'https://biblecli.org'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
