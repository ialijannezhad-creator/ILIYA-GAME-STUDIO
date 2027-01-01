using System;
using System.Linq;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEngine;

namespace IGS.BuildAutomation
{
    public static class BuildEntry
    {
        public static void BuildPlayer()
        {
            try
            {
                var targetName = Environment.GetEnvironmentVariable("IGS_UNITY_BUILD_TARGET") ?? "StandaloneLinux64";
                if (!Enum.TryParse(targetName, true, out BuildTarget target))
                    throw new ArgumentException("Unsupported Unity BuildTarget: " + targetName);

                var output = Environment.GetEnvironmentVariable("IGS_UNITY_BUILD_OUTPUT");
                if (string.IsNullOrWhiteSpace(output))
                    throw new ArgumentException("IGS_UNITY_BUILD_OUTPUT is missing.");

                var scenes = EditorBuildSettings.scenes
                    .Where(scene => scene.enabled)
                    .Select(scene => scene.path)
                    .ToArray();

                if (scenes.Length == 0)
                    throw new InvalidOperationException("No enabled scenes are configured in Build Settings.");

                var options = BuildOptions.None;
                if (Environment.GetEnvironmentVariable("IGS_UNITY_BUILD_DEVELOPMENT") == "1")
                    options |= BuildOptions.Development;

                var buildOptions = new BuildPlayerOptions
                {
                    scenes = scenes,
                    locationPathName = output,
                    target = target,
                    options = options
                };
                var report = BuildPipeline.BuildPlayer(buildOptions);
                if (report.summary.result != BuildResult.Succeeded || report.summary.totalErrors > 0)
                    throw new Exception("Unity player build failed: " + report.summary.result +
                                        ", errors=" + report.summary.totalErrors);

                Debug.Log("IGS_UNITY_BUILD_SUCCEEDED: " + output);
                EditorApplication.Exit(0);
            }
            catch (Exception exception)
            {
                Debug.LogException(exception);
                EditorApplication.Exit(1);
            }
        }
    }
}
