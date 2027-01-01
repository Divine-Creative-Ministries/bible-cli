Pod::Spec.new do |s|
  s.name           = 'LiveCard'
  s.version        = '1.0.0'
  s.summary        = 'Tells the gateway where to send live cards'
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
