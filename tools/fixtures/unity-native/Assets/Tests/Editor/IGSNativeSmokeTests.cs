using System.IO;
using NUnit.Framework;
using UnityEditor;

namespace IGS.NativeCI.Tests
{
    public class IGSNativeSmokeTests
    {
        [Test]
        public void MainSceneIsPresentAndEnabledInBuildSettings()
        {
            const string scenePath = "Assets/Scenes/Main.unity";
            Assert.IsTrue(File.Exists(scenePath), "Main scene asset should exist.");
            Assert.IsTrue(
                System.Array.Exists(EditorBuildSettings.scenes, scene => scene.enabled && scene.path == scenePath),
                "Main scene should be enabled in Build Settings.");
        }

        [Test]
        public void UnityProjectVersionIsDeclared()
        {
            Assert.IsTrue(File.Exists("ProjectSettings/ProjectVersion.txt"));
        }
    }
}
