import React from 'react';
import { Tabs } from 'expo-router';
import { DrawerShell } from '@/providers/DrawerProvider';
import { BouncyTabBar } from '@/components/BouncyTabBar';

export default function TabsLayout() {
  return (
    <DrawerShell>
      <Tabs
        tabBar={(props) => <BouncyTabBar {...props} />}
        screenOptions={{
          headerShown: false,
          lazy: false,
          freezeOnBlur: true,
          sceneStyle: { backgroundColor: 'transparent' },
        }}
      >
        <Tabs.Screen name="index" options={{ title: '今日' }} />
        <Tabs.Screen name="schedule" options={{ title: '课表' }} />
        <Tabs.Screen name="ai" options={{ title: 'AI' }} />
        <Tabs.Screen name="life" options={{ title: '生活' }} />
        <Tabs.Screen name="study" options={{ href: null }} />
        <Tabs.Screen name="profile" options={{ href: null }} />
      </Tabs>
    </DrawerShell>
  );
}
