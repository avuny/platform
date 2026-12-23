import { Platform, Pressable } from 'react-native';
import Animated from 'react-native-reanimated';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * This component is used to wrap animated views that should only be animated on native.
 * @param props - The props for the animated view.
 * @returns The animated view if the platform is native, otherwise the children.
 * @example
 * <NativeOnlyAnimatedView entering={FadeIn} exiting={FadeOut}>
 *   <Text>I am only animated on native</Text>
 * </NativeOnlyAnimatedView>
 */
function NativeOnlyAnimatedView(
  props: (Omit<React.ComponentProps<typeof Animated.View>, 'key'> & { as?: "View" }) | (Omit<React.ComponentProps<typeof AnimatedPressable>, 'key'> & { as: "Pressable" })
) {
  if (Platform.OS === 'web') {
    return <>{props.children as React.ReactNode}</>;
  } else {
    const rest = { ...props };
    delete (rest as { as?: string }).as;
    if (props.as === "Pressable") {
      return <AnimatedPressable {...(rest as unknown as Omit<React.ComponentProps<typeof AnimatedPressable>, 'key'>)} />;
    }
    return <Animated.View {...(rest as unknown as Omit<React.ComponentProps<typeof Animated.View>, 'key'>)} />;
  }
}

export { NativeOnlyAnimatedView };
