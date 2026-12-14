Pod::Spec.new do |s|
  s.name = 'LunaAppIcon'
  s.version = '1.0.0'
  s.summary = 'Home Screen icon selection for LUNA Shift'
  s.license = 'Proprietary'
  s.author = 'LUNA Shift'
  s.homepage = 'https://github.com/vladularu/LUNA-Shift'
  s.source = { :git => 'https://github.com/vladularu/LUNA-Shift.git' }
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
end
